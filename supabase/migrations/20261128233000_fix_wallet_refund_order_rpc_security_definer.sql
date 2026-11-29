-- Forward-only repair for the wallet refund RPC privilege boundary.
-- The private implementation remains inaccessible to client roles.
-- The public SECURITY DEFINER wrapper executes as postgres and delegates to it.
-- Apply only after verified Production/Preview backups and isolated restore/tests.

BEGIN;

DO $preflight$
DECLARE
  v_owner text;
  v_security_definer boolean;
  v_config text[];
BEGIN
  IF to_regprocedure('private.wallet_refund_order(uuid,numeric,text,text)') IS NULL THEN
    RAISE EXCEPTION 'WALLET_REFUND_PRIVATE_IMPLEMENTATION_MISSING';
  END IF;

  SELECT pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig
    INTO v_owner, v_security_definer, v_config
  FROM pg_proc p
  WHERE p.oid = 'private.wallet_refund_order(uuid,numeric,text,text)'::regprocedure;

  IF v_owner IS DISTINCT FROM 'postgres'
     OR v_security_definer IS DISTINCT FROM true
     OR NOT (coalesce(v_config, ARRAY[]::text[]) @> ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'WALLET_REFUND_PRIVATE_SECURITY_CONTRACT_FAILED';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.wallet_refund_order(
  p_order_id uuid,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.wallet_refund_order($1, $2, $3, $4);
$function$;

ALTER FUNCTION public.wallet_refund_order(uuid,numeric,text,text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.wallet_refund_order(uuid,numeric,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_refund_order(uuid,numeric,text,text) TO authenticated;

-- Preserve the private implementation as an internal-only entry point.
REVOKE ALL ON FUNCTION private.wallet_refund_order(uuid,numeric,text,text)
  FROM PUBLIC, anon, authenticated;

DO $contract$
DECLARE
  v_owner text;
  v_security_definer boolean;
  v_config text[];
  v_definition text;
BEGIN
  SELECT
    pg_get_userbyid(p.proowner),
    p.prosecdef,
    p.proconfig,
    pg_get_functiondef(p.oid)
  INTO v_owner, v_security_definer, v_config, v_definition
  FROM pg_proc p
  WHERE p.oid = 'public.wallet_refund_order(uuid,numeric,text,text)'::regprocedure;

  IF v_owner IS DISTINCT FROM 'postgres'
     OR v_security_definer IS DISTINCT FROM true
     OR NOT (coalesce(v_config, ARRAY[]::text[]) @> ARRAY['search_path=""'])
     OR position('private.wallet_refund_order' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'WALLET_REFUND_PUBLIC_WRAPPER_CONTRACT_FAILED';
  END IF;

  IF has_function_privilege('anon',
       'public.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated',
       'public.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'WALLET_REFUND_PUBLIC_EXECUTE_CONTRACT_FAILED';
  END IF;

  IF has_function_privilege('anon',
       'private.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'private.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'WALLET_REFUND_PRIVATE_EXECUTE_CONTRACT_FAILED';
  END IF;
END;
$contract$;

COMMIT;
