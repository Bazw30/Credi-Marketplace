-- Restrict product-specific commission changes to administrators or trusted server automation.
begin;
create or replace function public.guard_affiliate_commission_override()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.commission_rate_override is distinct from old.commission_rate_override
     and coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not coalesce(public.is_admin(), false) then
    raise exception 'affiliate_commission_override_requires_admin' using errcode = '42501';
  end if;
  if new.commission_rate_override is not null
     and (new.commission_rate_override < 0 or new.commission_rate_override > 1) then
    raise exception 'affiliate_commission_override_out_of_range' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_affiliate_commission_override on public.affiliate_product_links;
create trigger trg_guard_affiliate_commission_override
before update of commission_rate_override on public.affiliate_product_links
for each row execute function public.guard_affiliate_commission_override();
revoke all on function public.guard_affiliate_commission_override() from public, anon, authenticated;
commit;
