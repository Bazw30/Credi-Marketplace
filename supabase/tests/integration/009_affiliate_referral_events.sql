-- CREDI MARKETPLACE
-- Integration Test 009: idempotent referral event schema and privileges.
-- This test is read-only and can run in a disposable Supabase test database.

DO $$
DECLARE
  v_function regprocedure;
  v_table_exists boolean;
BEGIN
  SELECT to_regclass('public.affiliate_referral_events') IS NOT NULL INTO v_table_exists;
  IF NOT v_table_exists THEN
    RAISE EXCEPTION 'FAIL: affiliate_referral_events table is missing.';
  END IF;

  SELECT to_regprocedure(
    'public.record_affiliate_referral_event(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text,text)'
  ) INTO v_function;
  IF v_function IS NULL THEN
    RAISE EXCEPTION 'FAIL: record_affiliate_referral_event RPC signature is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.affiliate_referral_events'::regclass
      AND conname = 'affiliate_referral_events_affiliate_idempotency_unique'
      AND contype = 'u'
  ) THEN
    RAISE EXCEPTION 'FAIL: affiliate idempotency uniqueness constraint is missing.';
  END IF;

  IF has_table_privilege('anon', 'public.affiliate_referral_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.affiliate_referral_events', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: referral event table is directly readable by client roles.';
  END IF;

  IF has_function_privilege('anon', v_function, 'EXECUTE')
     OR has_function_privilege('authenticated', v_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: privileged referral event RPC is callable by client roles.';
  END IF;

  IF NOT has_function_privilege('service_role', v_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: service_role cannot execute referral event RPC.';
  END IF;

  RAISE NOTICE 'PASS: referral event schema, idempotency constraint and server-only ACL verified.';
END $$;
