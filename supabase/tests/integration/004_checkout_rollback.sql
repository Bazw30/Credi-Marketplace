-- Credi Marketplace — Integration Test 004: checkout rollback.
-- Forces the checkout RPC to fail after its first valid item and verifies that
-- no order, item, inventory change, reservation, movement or idempotency record
-- survives the failed PL/pgSQL exception subtransaction.
-- Run only against an isolated database restored from verified backups.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $test$
DECLARE
  v_buyer uuid;
  v_product uuid;
  v_key text := 'checkout-rollback-' || replace(gen_random_uuid()::text, '-', '');
  v_stock_before integer;
  v_available_before integer;
  v_reserved_before integer;
  v_orders_before bigint;
  v_items_before bigint;
  v_reservations_before bigint;
  v_movements_before bigint;
  v_orders_after bigint;
  v_items_after bigint;
  v_reservations_after bigint;
  v_movements_after bigint;
  v_stock_after integer;
  v_available_after integer;
  v_reserved_after integer;
  v_idempotency_after bigint;
  v_failed boolean := false;
  v_error text;
BEGIN
  IF to_regprocedure('public.create_pending_order_batch(uuid,jsonb,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Required checkout RPC is missing';
  END IF;
  SELECT id INTO v_buyer FROM public.profiles ORDER BY created_at, id LIMIT 1;
  IF v_buyer IS NULL THEN RAISE EXCEPTION 'No existing profile fixture is available'; END IF;
  SELECT p.id, p.stock, i.available_quantity, i.reserved_quantity
    INTO v_product, v_stock_before, v_available_before, v_reserved_before
  FROM public.products p JOIN public.inventory i ON i.product_id = p.id
  WHERE p.is_active = true AND p.stock >= 1 AND i.available_quantity >= 1
  ORDER BY p.created_at NULLS LAST, p.id LIMIT 1;
  IF v_product IS NULL THEN RAISE EXCEPTION 'No active product with synchronized available stock exists'; END IF;
  SELECT count(*) INTO v_orders_before FROM public.orders WHERE buyer_id = v_buyer;
  SELECT count(*) INTO v_items_before FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id WHERE o.buyer_id = v_buyer;
  SELECT count(*) INTO v_reservations_before FROM public.inventory_reservations WHERE product_id = v_product;
  SELECT count(*) INTO v_movements_before FROM public.inventory_movements WHERE product_id = v_product;
  BEGIN
    PERFORM public.create_pending_order_batch(
      v_buyer,
      jsonb_build_array(
        jsonb_build_object('product_id', v_product, 'quantity', 1),
        jsonb_build_object('product_id', gen_random_uuid(), 'quantity', 1)
      ),
      NULL, v_key
    );
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'Invalid checkout unexpectedly succeeded'; END IF;
  SELECT count(*) INTO v_orders_after FROM public.orders WHERE buyer_id = v_buyer;
  SELECT count(*) INTO v_items_after FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id WHERE o.buyer_id = v_buyer;
  SELECT count(*) INTO v_reservations_after FROM public.inventory_reservations WHERE product_id = v_product;
  SELECT count(*) INTO v_movements_after FROM public.inventory_movements WHERE product_id = v_product;
  SELECT p.stock, i.available_quantity, i.reserved_quantity
    INTO v_stock_after, v_available_after, v_reserved_after
  FROM public.products p JOIN public.inventory i ON i.product_id = p.id WHERE p.id = v_product;
  SELECT count(*) INTO v_idempotency_after
  FROM public.idempotency_keys
  WHERE user_id = v_buyer AND endpoint = '/api/checkout' AND idempotency_key = v_key;
  IF v_orders_after <> v_orders_before OR v_items_after <> v_items_before
     OR v_reservations_after <> v_reservations_before
     OR v_movements_after <> v_movements_before
     OR v_stock_after IS DISTINCT FROM v_stock_before
     OR v_available_after IS DISTINCT FROM v_available_before
     OR v_reserved_after IS DISTINCT FROM v_reserved_before
     OR v_idempotency_after <> 0 THEN
    RAISE EXCEPTION 'Checkout rollback failure: one or more partial effects remain';
  END IF;
  RAISE NOTICE 'CHECKOUT ROLLBACK TEST PASSED; expected rejection: %', v_error;
END;
$test$;
ROLLBACK;
