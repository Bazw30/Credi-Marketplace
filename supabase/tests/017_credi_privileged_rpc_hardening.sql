-- Contract checks for the Preview-only SECURITY DEFINER refinements.
-- The assertions are conditional because these functions are not in Production yet.

do $$
declare
  fn oid;
  definition text;
begin
  fn := to_regprocedure('public.wallet_transfer(uuid,numeric,text,text)');
  if fn is not null then
    definition := lower(pg_get_functiondef(fn));
    if position('p_amount is null' in definition) = 0 then
      raise exception 'WALLET_TRANSFER_NULL_AMOUNT_GUARD_MISSING';
    end if;
    if position('auth.uid()' in definition) = 0
       or position('idempotency' in definition) = 0
       or position('insufficient_funds' in definition) = 0 then
      raise exception 'WALLET_TRANSFER_SECURITY_CONTRACT_MISSING';
    end if;
  end if;

  fn := to_regprocedure('public.create_credichat_direct_conversation(uuid,uuid,uuid,uuid,uuid,text,jsonb)');
  if fn is not null then
    definition := lower(pg_get_functiondef(fn));
    if position('b2b_product_context_forbidden' in definition) = 0 then
      raise exception 'CREDICHAT_B2B_CONTEXT_OWNERSHIP_GUARD_MISSING';
    end if;
  end if;

  fn := to_regprocedure('public.create_credichat_group_conversation(text,uuid[])');
  if fn is not null then
    definition := lower(pg_get_functiondef(fn));
    if position('credichat_group_create:' in definition) = 0 then
      raise exception 'CREDICHAT_GROUP_CREATE_RATE_LIMIT_MISSING';
    end if;
  end if;

  fn := to_regprocedure('public.invite_credichat_group_member(uuid,uuid)');
  if fn is not null then
    definition := lower(pg_get_functiondef(fn));
    if position('credichat_group_invite:' in definition) = 0 then
      raise exception 'CREDICHAT_GROUP_INVITE_RATE_LIMIT_MISSING';
    end if;
  end if;
end
$$;
