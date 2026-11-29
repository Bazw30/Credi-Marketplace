-- Credi Marketplace — Wallet refund RPC security contract.
-- Run only after the forward-only refund wrapper migration in an isolated database.
-- This test does not execute a refund or alter financial data.

DO $test$
DECLARE
  v_public_owner text;
  v_public_definer boolean;
  v_public_config text[];
  v_public_definition text;
  v_private_owner text;
  v_private_definer boolean;
  v_private_config text[];
BEGIN
  IF to_regprocedure('public.wallet_refund_order(uuid,numeric,text,text)') IS NULL
     OR to_regprocedure('private.wallet_refund_order(uuid,numeric,text,text)') IS NULL THEN
    RAISE EXCEPTION 'WALLET_REFUND_RPC_MISSING';
  END IF;

  SELECT pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         pg_get_functiondef(p.oid)
    INTO v_public_owner, v_public_definer, v_public_config, v_public_definition
  FROM pg_proc p
  WHERE p.oid = 'public.wallet_refund_order(uuid,numeric,text,text)'::regprocedure;

  SELECT pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig
    INTO v_private_owner, v_private_definer, v_private_config
  FROM pg_proc p
  WHERE p.oid = 'private.wallet_refund_order(uuid,numeric,text,text)'::regprocedure;

  IF v_public_owner <> 'postgres' OR NOT v_public_definer
     OR NOT (coalesce(v_public_config, ARRAY[]::text[]) @> ARRAY['search_path=""'])
     OR position('private.wallet_refund_order' IN v_public_definition) = 0 THEN
    RAISE EXCEPTION 'WALLET_REFUND_PUBLIC_WRAPPER_INVALID';
  END IF;

  IF v_private_owner <> 'postgres' OR NOT v_private_definer
     OR NOT (coalesce(v_private_config, ARRAY[]::text[]) @> ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'WALLET_REFUND_PRIVATE_IMPLEMENTATION_INVALID';
  END IF;

  IF has_function_privilege('anon',
       'public.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated',
       'public.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'WALLET_REFUND_PUBLIC_GRANTS_INVALID';
  END IF;

  IF has_function_privilege('anon',
       'private.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'private.wallet_refund_order(uuid,numeric,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'WALLET_REFUND_PRIVATE_GRANTS_INVALID';
  END IF;

  RAISE NOTICE 'WALLET REFUND RPC SECURITY CONTRACT: PASSED';
END;
$test$;
