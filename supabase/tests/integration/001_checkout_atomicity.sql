-- Credi Marketplace — Integration Test 001: checkout atomicity
-- Runs inside a transaction and always rolls back.
-- Requires an isolated Supabase/PostgreSQL test database with the application schema.
-- Never point TEST_DATABASE_URL at Production.

BEGIN;
SET LOCAL TIME ZONE 'UTC';

DO $test$
DECLARE
  v_buyer uuid := gen_random_uuid();
  v_product uuid;
  v_initial_stock numeric;
  v_stock_after numeric;
  v_orders_before bigint;
  v_orders_after bigint;
  v_items_before bigint;
  v_items_after bigint;
  v_rejected boolean := false;
  v_error text;
BEGIN
  IF to_regprocedure('public.create_pending_order_batch(uuid,jsonb,text)') IS NULL THEN
    RAISE EXCEPTION 'Required RPC public.create_pending_order_batch(uuid,jsonb,text) is missing';
  END IF;

  INSERT INTO public.profiles (
    id, email, full_name, role, is_active, created_at, updated_at
  )
  VALUES (
    v_buyer,
    'checkout-atomicity-' || replace(v_buyer::text, '-', '') || '@test.invalid',
    'Checkout Atomicity Test',
    'customer',
    true,
    now(),
    now()
  );

  SELECT id, stock
    INTO v_product, v_initial_stock
  FROM public.products
  WHERE is_active = true
    AND stock >= 1
  ORDER BY created_at NULLS LAST, id
  LIMIT 1;

  IF v_product IS NULL THEN
    RAISE EXCEPTION 'No active product with stock >= 1 is available for the isolated test';
  END IF;

  SELECT count(*) INTO v_orders_before
  FROM public.orders
  WHERE customer_id = v_buyer;

  SELECT count(*) INTO v_items_before
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.customer_id = v_buyer;

  -- A mixed batch contains one valid product and one nonexistent product.
  -- The RPC must reject the whole operation without persisting partial work.
  BEGIN
    PERFORM public.create_pending_order_batch(
      v_buyer,
      jsonb_build_array(
        jsonb_build_object('product_id', v_product, 'quantity', 1),
        jsonb_build_object('product_id', gen_random_uuid(), 'quantity', 1)
      ),
      NULL
    );
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    v_rejected := true;
  END;

  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Invalid mixed checkout batch was unexpectedly accepted';
  END IF;

  SELECT count(*) INTO v_orders_after
  FROM public.orders
  WHERE customer_id = v_buyer;

  SELECT count(*) INTO v_items_after
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.customer_id = v_buyer;

  SELECT stock INTO v_stock_after
  FROM public.products
  WHERE id = v_product;

  IF v_orders_after <> v_orders_before THEN
    RAISE EXCEPTION 'Atomicity failure: order count changed from % to %',
      v_orders_before, v_orders_after;
  END IF;

  IF v_items_after <> v_items_before THEN
    RAISE EXCEPTION 'Atomicity failure: order item count changed from % to %',
      v_items_before, v_items_after;
  END IF;

  IF v_stock_after IS DISTINCT FROM v_initial_stock THEN
    RAISE EXCEPTION 'Atomicity failure: product stock changed from % to %',
      v_initial_stock, v_stock_after;
  END IF;

  RAISE NOTICE 'CHECKOUT ATOMICITY TEST PASSED; rejected error: %', v_error;
END;
$test$;

ROLLBACK;
