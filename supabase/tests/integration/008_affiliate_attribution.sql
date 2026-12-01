-- CREDI MARKETPLACE
-- Integration Test 008: affiliate attribution schema and order linkage.
-- Uses existing non-production fixtures only; never writes financial state.

BEGIN;

DO $$
DECLARE
  v_affiliate_id uuid;
  v_user_id uuid;
  v_ref text;
  v_order_id uuid;
  v_attribution_count integer;
  v_commission numeric;
BEGIN
  SELECT id, code
    INTO v_affiliate_id, v_ref
  FROM public.affiliates
  WHERE is_active = true
  ORDER BY created_at
  LIMIT 1;

  IF v_affiliate_id IS NULL THEN
    RAISE NOTICE 'TEST SKIPPED: no active affiliate fixture exists.';
    RETURN;
  END IF;

  SELECT buyer_id, id
    INTO v_user_id, v_order_id
  FROM public.orders
  WHERE affiliate_ref = v_ref
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_order_id IS NULL THEN
    RAISE NOTICE 'TEST SKIPPED: no order fixture references the affiliate code.';
    RETURN;
  END IF;

  SELECT count(*)
    INTO v_attribution_count
  FROM public.affiliate_attributions
  WHERE order_id = v_order_id
    AND affiliate_id = v_affiliate_id;

  IF v_attribution_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected exactly one attribution for the order; got %.', v_attribution_count;
  END IF;

  SELECT commission_amount
    INTO v_commission
  FROM public.affiliate_attributions
  WHERE order_id = v_order_id
    AND affiliate_id = v_affiliate_id;

  IF v_commission IS NULL OR v_commission < 0 THEN
    RAISE EXCEPTION 'FAIL: affiliate commission is invalid.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.affiliates a
    WHERE a.id = v_affiliate_id
      AND a.user_id = v_user_id
  ) AND v_commission > 0 THEN
    RAISE EXCEPTION 'FAIL: self-referral generated a positive commission.';
  END IF;

  RAISE NOTICE 'PASS: one order attribution, non-negative commission and self-referral invariant verified.';
END $$;

ROLLBACK;
