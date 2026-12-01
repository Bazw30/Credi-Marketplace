-- Harden direct chat B2B context, wallet null amount, and group invitation abuse controls.
-- These functions are Preview-only today; each patch is conditional and is a no-op
-- in environments where the corresponding signature is not present.

begin;

do $wallet$
declare
  fn oid;
  definition text;
  patched text;
  needle text := 'if a<=0 or a>1000000000000 then raise exception ''INVALID_AMOUNT''; end if;';
  replacement text := 'if p_amount is null or a is null or a<=0 or a>1000000000000 then raise exception ''INVALID_AMOUNT''; end if;';
begin
  fn := to_regprocedure('public.wallet_transfer(uuid,numeric,text,text)');
  if fn is not null then
    definition := pg_get_functiondef(fn);
    if position('p_amount is null' in lower(definition)) = 0 then
      patched := replace(definition, needle, replacement);
      if patched = definition then
        raise exception 'WALLET_TRANSFER_NULL_AMOUNT_PATCH_ANCHOR_MISSING';
      end if;
      execute patched;
    end if;
  end if;
end
$wallet$;

do $direct_chat$
declare
  fn oid;
  definition text;
  patched text;
  needle text := 'if p_store_id is not null then select * into st from public.stores where id=p_store_id; if not found or st.vendor_id not in(u,p_target_user_id) then raise exception ''STORE_CONTEXT_FORBIDDEN''; end if; end if;';
  replacement text := 'if p_store_id is not null then select * into st from public.stores where id=p_store_id; if not found or st.vendor_id not in(u,p_target_user_id) then raise exception ''STORE_CONTEXT_FORBIDDEN''; end if; end if; '
    || 'if p_b2b_product_id is not null then if not exists (select 1 from public.b2b_products bp where bp.id=p_b2b_product_id and bp.supplier_id in(u,p_target_user_id)) then raise exception ''B2B_PRODUCT_CONTEXT_FORBIDDEN'' using errcode=''42501''; end if; end if;';
begin
  fn := to_regprocedure('public.create_credichat_direct_conversation(uuid,uuid,uuid,uuid,uuid,text,jsonb)');
  if fn is not null then
    definition := pg_get_functiondef(fn);
    if position('b2b_product_context_forbidden' in lower(definition)) = 0 then
      patched := replace(definition, needle, replacement);
      if patched = definition then
        raise exception 'CREDICHAT_DIRECT_B2B_CONTEXT_PATCH_ANCHOR_MISSING';
      end if;
      execute patched;
    end if;
  end if;
end
$direct_chat$;

do $group_create$
declare
  fn oid;
  definition text;
  patched text;
  needle text := 'if v_actor is null then
    raise exception ''NOT_AUTHENTICATED'' using errcode = ''42501'';
  end if;';
  replacement text := needle || E'

  if not coalesce((
    select rl.allowed
    from public.consume_api_rate_limit(''credichat_group_create:'' || v_actor::text, 5, 3600) rl
  ), false) then
    raise exception ''RATE_LIMITED'' using errcode = ''42900'';
  end if;';
begin
  fn := to_regprocedure('public.create_credichat_group_conversation(text,uuid[])');
  if fn is not null then
    definition := pg_get_functiondef(fn);
    if position('credichat_group_create:' in lower(definition)) = 0 then
      patched := replace(definition, needle, replacement);
      if patched = definition then
        raise exception 'CREDICHAT_GROUP_CREATE_RATE_LIMIT_PATCH_ANCHOR_MISSING';
      end if;
      execute patched;
    end if;
  end if;
end
$group_create$;

do $group_invite$
declare
  fn oid;
  definition text;
  patched text;
  needle text := 'if v_actor is null then
    raise exception ''NOT_AUTHENTICATED'' using errcode = ''42501'';
  end if;';
  replacement text := needle || E'

  if not coalesce((
    select rl.allowed
    from public.consume_api_rate_limit(''credichat_group_invite:'' || v_actor::text, 20, 3600) rl
  ), false) then
    raise exception ''RATE_LIMITED'' using errcode = ''42900'';
  end if;';
begin
  fn := to_regprocedure('public.invite_credichat_group_member(uuid,uuid)');
  if fn is not null then
    definition := pg_get_functiondef(fn);
    if position('credichat_group_invite:' in lower(definition)) = 0 then
      patched := replace(definition, needle, replacement);
      if patched = definition then
        raise exception 'CREDICHAT_GROUP_INVITE_RATE_LIMIT_PATCH_ANCHOR_MISSING';
      end if;
      execute patched;
    end if;
  end if;
end
$group_invite$;

commit;
