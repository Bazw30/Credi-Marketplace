-- Credi Marketplace — Integration Test 003: checkout idempotency.
-- Exercises the real checkout RPC twice with the same key and request.
-- All fixture mutations are rolled back by the outer transaction.
-- Run only against an isolated database restored from verified backups.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $test$
DECLARE
  v_buyer uuid;
  v_product uuid;
  v_key text := 'checkout-idempotency-' || replace(gen_random_uuid()::text, '-', '');
  v_items jsonb;
  v_first record;
  v_second record;
  v_stock_before integer;
  v_stock_after integer;
  v_available_before integer;
  v_available_after integer;
  v_reserved_before integer;
  v_reserved_after integer;
  v_orders_before bigint;
  v_orders_after bigint;
  v_idempotency_count bigint;
  v_index_exists boolean;
BEGIN
  IF to_regprocedure('public.create_pending_order_batch(uuid,jsonb,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Required checkout RPC is missing';
  END IF;
  SELECT id INTO v_buyer FROM public.profiles ORDER BY created_at, id LIMIT 1;
  IF v_buyer IS NULL THEN RAISE EXCEPTION 'No existing profile fixture is available'; END IF;
  SELECT p.id, p.stock, i.available_quantity, i.reserved_quantity
    INTO v_product, v_stock_before, v_available_before, v_reserved_before
  FROM public.products p JOIN public.inventory i ON i.product_id = p.id
  WHERE p.is_active = true AND p.stock >= 2 AND i.available_quantity >= 2
  ORDER BY p.created_at NULLS LAST, p.id LIMIT 1;
  IF v_product IS NULL THEN RAISE EXCEPTION 'No active product with at least two available units exists'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = tbl.relnamespace
    WHERE n.nspname = 'public' AND tbl.relname = 'idempotency_keys'
      AND idx.relname = 'ux_idempotency_user_endpoint_key' AND i.indisunique
  ) INTO v_index_exists;
  IF NOT v_index_exists THEN RAISE EXCEPTION 'Unique idempotency index is missing'; END IF;
  SELECT count(*) INTO v_orders_before FROM public.orders WHERE buyer_id = v_buyer;
  v_items := jsonb_build_array(jsonb_build_object('product_id', v_product, 'quantity', 1));
  SELECT * INTO v_first FROM public.create_pending_order_batch(v_buyer, v_items, NULL, v_key);
  SELECT * INTO v_second FROM public.create_pending_order_batch(v_buyer, v_items, NULL, v_key);
  IF v_first.order_id IS NULL OR v_second.order_id IS NULL
     OR v_first.order_id IS DISTINCT FROM v_second.order_id THEN
    RAISE EXCEPTION 'Same idempotency key did not return the original order';
  END IF;
  SELECT count(*) INTO v_orders_after FROM public.orders WHERE buyer_id = v_buyer;
  SELECT p.stock, i.available_quantity, i.reserved_quantity
    INTO v_stock_after, v_available_after, v_reserved_after
  FROM public.products p JOIN public.inventory i ON i.product_id = p.id WHERE p.id = v_product;
  IF v_orders_after <> v_orders_before + 1 THEN RAISE EXCEPTION 'Expected exactly one new order'; END IF;
  IF v_stock_after <> v_stock_before - 1
     OR v_available_after <> v_available_before - 1
     OR v_reserved_after <> v_reserved_before + 1 THEN
    RAISE EXCEPTION 'Inventory was not changed exactly once';
  END IF;
  SELECT count(*) INTO v_idempotency_count
  FROM public.idempotency_keys
  WHERE user_id = v_buyer AND endpoint = '/api/checkout'
    AND idempotency_key = v_key AND resource_id = v_first.order_id
    AND status_code = 201 AND response_body ->> 'order_id' = v_first.order_id::text;
  IF v_idempotency_count <> 1 THEN RAISE EXCEPTION 'Idempotency record/response does not match the created order'; END IF;
  RAISE NOTICE 'CHECKOUT IDEMPOTENCY TEST PASSED; order_id=%', v_first.order_id;
END;
$test$;
ROLLBACK;
