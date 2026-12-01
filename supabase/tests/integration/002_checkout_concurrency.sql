-- Credi Marketplace — Integration Test 002: checkout concurrency preflight.
-- IMPORTANT: this is a SQL preflight, NOT a two-session race test.
-- A real concurrency certification must run checkout from two independent
-- PostgreSQL sessions against the same one-unit fixture in the isolated restore.
-- This file deliberately does not claim to simulate concurrency in one session.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $test$
DECLARE
  v_rpc_oid oid;
  v_rpc_definition text;
  v_rpc_is_definer boolean;
  v_rpc_config text[];
  v_inventory_check boolean;
  v_product_stock_check boolean;
BEGIN
  v_rpc_oid := to_regprocedure('public.create_pending_order_batch(uuid,jsonb,text,text)');
  IF v_rpc_oid IS NULL THEN RAISE EXCEPTION 'Required four-argument checkout RPC is missing'; END IF;
  SELECT pg_get_functiondef(p.oid), p.prosecdef, p.proconfig
    INTO v_rpc_definition, v_rpc_is_definer, v_rpc_config
  FROM pg_proc p WHERE p.oid = v_rpc_oid;
  IF position('FOR UPDATE' IN upper(v_rpc_definition)) = 0 THEN
    RAISE EXCEPTION 'Checkout RPC does not contain a row-locking clause';
  END IF;
  IF NOT v_rpc_is_definer OR NOT (coalesce(v_rpc_config, ARRAY[]::text[]) @> ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'Checkout RPC SECURITY DEFINER/search_path contract is invalid';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'inventory'
      AND c.contype = 'c' AND replace(pg_get_constraintdef(c.oid), ' ', '') ILIKE '%available_quantity>=0%'
  ) INTO v_inventory_check;
  SELECT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'products'
      AND c.contype = 'c' AND replace(pg_get_constraintdef(c.oid), ' ', '') ILIKE '%stock>=0%'
  ) INTO v_product_stock_check;
  IF NOT v_inventory_check OR NOT v_product_stock_check THEN
    RAISE EXCEPTION 'Non-negative inventory/product stock constraints are missing';
  END IF;
  RAISE NOTICE 'CHECKOUT CONCURRENCY PREFLIGHT PASSED; two-session race remains untested';
END;
$test$;
ROLLBACK;
