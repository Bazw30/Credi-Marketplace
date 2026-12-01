-- Forward-only repair candidate for the Production/Preview wallet_transfer RPC contract.
-- DO NOT APPLY until both database backups and an isolated restore are verified.
-- The public boundary must execute as postgres so authenticated callers can invoke
-- the private SECURITY DEFINER implementation without granting direct private EXECUTE.
-- The private implementation is the canonical journal-aware implementation.

BEGIN;

DO $preflight$
DECLARE
  v_private_owner text;
  v_public_owner text;
  v_private_security_definer boolean;
  v_private_config text[];
BEGIN
  SELECT pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig
    INTO v_private_owner, v_private_security_definer, v_private_config
  FROM pg_proc p
  WHERE p.oid = 'private.wallet_transfer(uuid,numeric,text,text)'::regprocedure;

  SELECT pg_get_userbyid(p.proowner)
    INTO v_public_owner
  FROM pg_proc p
  WHERE p.oid = 'public.wallet_transfer(uuid,numeric,text,text)'::regprocedure;

  IF v_private_owner IS DISTINCT FROM 'postgres'
     OR v_public_owner IS DISTINCT FROM 'postgres'
     OR v_private_security_definer IS DISTINCT FROM true
     OR NOT (coalesce(v_private_config, ARRAY[]::text[]) @> ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'WALLET_TRANSFER_PRECONDITION_FAILED';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.wallet_transfer(
  p_to_user_id uuid,
  p_amount numeric,
  p_currency text DEFAULT 'USD'::text,
  p_idempotency_key text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.wallet_transfer($1, $2, $3, $4);
$function$;

REVOKE ALL ON FUNCTION public.wallet_transfer(uuid,numeric,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_transfer(uuid,numeric,text,text) TO authenticated, service_role;

-- Do not grant authenticated or anon direct access to the private implementation.
-- Preserve any existing service_role grant; backend call sites must be audited
-- before changing that separate privilege.
REVOKE ALL ON FUNCTION private.wallet_transfer(uuid,numeric,text,text) FROM PUBLIC, anon, authenticated;

DO $contract$
DECLARE
  v_public_owner text;
  v_public_definer boolean;
  v_public_config text[];
  v_public_definition text;
BEGIN
  SELECT
    pg_get_userbyid(p.proowner),
    p.prosecdef,
    p.proconfig,
    pg_get_functiondef(p.oid)
  INTO v_public_owner, v_public_definer, v_public_config, v_public_definition
  FROM pg_proc p
  WHERE p.oid = 'public.wallet_transfer(uuid,numeric,text,text)'::regprocedure;

  IF v_public_owner IS DISTINCT FROM 'postgres'
     OR v_public_definer IS DISTINCT FROM true
     OR NOT (coalesce(v_public_config, ARRAY[]::text[]) @> ARRAY['search_path=""'])
     OR position('private.wallet_transfer' in v_public_definition) = 0 THEN
    RAISE EXCEPTION 'WALLET_TRANSFER_PUBLIC_WRAPPER_CONTRACT_FAILED';
  END IF;

  IF has_function_privilege('anon','public.wallet_transfer(uuid,numeric,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.wallet_transfer(uuid,numeric,text,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.wallet_transfer(uuid,numeric,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'WALLET_TRANSFER_PUBLIC_EXECUTE_CONTRACT_FAILED';
  END IF;

  IF has_function_privilege('anon','private.wallet_transfer(uuid,numeric,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','private.wallet_transfer(uuid,numeric,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'WALLET_TRANSFER_PRIVATE_EXECUTE_CONTRACT_FAILED';
  END IF;
END;
$contract$;

COMMIT;
