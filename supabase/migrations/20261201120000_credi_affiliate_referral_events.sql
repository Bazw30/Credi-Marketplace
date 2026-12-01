-- Credi Marketplace: idempotent first-party affiliate referral events.
-- This migration is additive. It does not alter orders, balances, commissions or existing attribution rows.

begin;

create table if not exists public.affiliate_referral_events (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates(id) on delete restrict,
  product_link_id uuid references public.affiliate_product_links(id) on delete set null,
  session_id uuid,
  visitor_id uuid,
  user_id uuid references public.profiles(id) on delete set null,
  idempotency_key text not null,
  event_type text not null default 'click',
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  landing_path text,
  referrer_host text,
  created_at timestamptz not null default now(),
  constraint affiliate_referral_events_type_check check (event_type in ('click','landing')),
  constraint affiliate_referral_events_idempotency_check check (length(idempotency_key) between 8 and 128),
  constraint affiliate_referral_events_landing_check check (
    landing_path is null or (left(landing_path, 1) = '/' and length(landing_path) <= 2048)
  ),
  constraint affiliate_referral_events_referrer_check check (referrer_host is null or length(referrer_host) <= 255),
  constraint affiliate_referral_events_utm_lengths check (
    (utm_source is null or length(utm_source) <= 200) and
    (utm_medium is null or length(utm_medium) <= 200) and
    (utm_campaign is null or length(utm_campaign) <= 200) and
    (utm_content is null or length(utm_content) <= 200) and
    (utm_term is null or length(utm_term) <= 200)
  ),
  constraint affiliate_referral_events_affiliate_idempotency_unique unique (affiliate_id, idempotency_key)
);

create index if not exists affiliate_referral_events_affiliate_created_idx
  on public.affiliate_referral_events (affiliate_id, created_at desc);
create index if not exists affiliate_referral_events_product_created_idx
  on public.affiliate_referral_events (product_link_id, created_at desc)
  where product_link_id is not null;
create index if not exists affiliate_referral_events_session_idx
  on public.affiliate_referral_events (session_id, created_at desc)
  where session_id is not null;

alter table public.affiliate_referral_events enable row level security;
revoke all on table public.affiliate_referral_events from public, anon, authenticated;
grant all on table public.affiliate_referral_events to service_role;

create or replace function public.record_affiliate_referral_event(
  p_affiliate_id uuid,
  p_product_link_id uuid,
  p_session_id uuid,
  p_visitor_id uuid,
  p_user_id uuid,
  p_idempotency_key text,
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null,
  p_utm_content text default null,
  p_utm_term text default null,
  p_landing_path text default null,
  p_referrer_host text default null
)
returns table(event_id uuid, inserted boolean, product_click_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_inserted boolean := false;
  v_click_count bigint := 0;
  v_link public.affiliate_product_links%rowtype;
begin
  if p_affiliate_id is null then
    raise exception 'affiliate_required' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.affiliates a
    where a.id = p_affiliate_id and a.is_active = true
  ) then
    raise exception 'affiliate_not_active' using errcode = '23514';
  end if;

  if p_product_link_id is not null then
    select * into v_link
    from public.affiliate_product_links l
    where l.id = p_product_link_id
      and l.affiliate_id = p_affiliate_id
      and l.is_active = true
    for update;
    if not found then
      raise exception 'affiliate_product_link_not_active' using errcode = '23514';
    end if;
  end if;

  insert into public.affiliate_referral_events (
    affiliate_id, product_link_id, session_id, visitor_id, user_id,
    idempotency_key, event_type, utm_source, utm_medium, utm_campaign,
    utm_content, utm_term, landing_path, referrer_host
  ) values (
    p_affiliate_id, p_product_link_id, p_session_id, p_visitor_id, p_user_id,
    p_idempotency_key, 'click', nullif(left(trim(coalesce(p_utm_source,'')),200),''),
    nullif(left(trim(coalesce(p_utm_medium,'')),200),''),
    nullif(left(trim(coalesce(p_utm_campaign,'')),200),''),
    nullif(left(trim(coalesce(p_utm_content,'')),200),''),
    nullif(left(trim(coalesce(p_utm_term,'')),200),''),
    nullif(left(trim(coalesce(p_landing_path,'')),2048),''),
    nullif(left(trim(coalesce(p_referrer_host,'')),255),'')
  )
  on conflict (affiliate_id, idempotency_key) do nothing
  returning id into v_event_id;

  v_inserted := v_event_id is not null;

  if not v_inserted then
    select e.id into v_event_id
    from public.affiliate_referral_events e
    where e.affiliate_id = p_affiliate_id
      and e.idempotency_key = p_idempotency_key;
  elsif p_product_link_id is not null then
    update public.affiliate_product_links
       set clicks = clicks + 1,
           updated_at = now()
     where id = p_product_link_id
     returning clicks into v_click_count;
  end if;

  if p_product_link_id is not null and v_click_count = 0 then
    select l.clicks into v_click_count
    from public.affiliate_product_links l
    where l.id = p_product_link_id;
  end if;

  return query select v_event_id, v_inserted, coalesce(v_click_count,0);
end;
$$;

revoke all on function public.record_affiliate_referral_event(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.record_affiliate_referral_event(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text
) to service_role;

commit;
