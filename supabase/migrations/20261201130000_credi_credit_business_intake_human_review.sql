-- CREDI Credit: controlled business-credit request intake.
-- This migration does NOT implement credit scoring, automated underwriting,
-- credit approval/decline, lending, disbursement, or credit-bureau access.
-- No raw IP, bank credentials, card data, or free-form financial documents are stored.

begin;

create table if not exists public.credi_credit_cases (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  applicant_user_id uuid not null references auth.users(id) on delete restrict,
  request_type text not null check (
    request_type in (
      'working_capital',
      'inventory_financing',
      'invoice_financing',
      'equipment_financing'
    )
  ),
  requested_amount numeric(18,2) not null check (requested_amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  country char(2) not null check (country ~ '^[A-Z]{2}$'),
  consent_version text not null check (char_length(btrim(consent_version)) between 1 and 80),
  consented_at timestamptz not null,
  idempotency_key uuid not null unique,
  status text not null default 'submitted' check (
    status in ('submitted','in_review','additional_information','completed','withdrawn')
  ),
  review_required boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists credi_credit_cases_applicant_created_idx
  on public.credi_credit_cases(applicant_user_id, created_at desc);
create index if not exists credi_credit_cases_store_created_idx
  on public.credi_credit_cases(store_id, created_at desc);
create index if not exists credi_credit_cases_status_created_idx
  on public.credi_credit_cases(status, created_at desc);

create table if not exists public.credi_credit_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.credi_credit_cases(id) on delete restrict,
  event_type text not null check (event_type in ('submitted','status_changed')),
  previous_status text,
  new_status text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_type text not null check (actor_type in ('applicant','reviewer','system')),
  created_at timestamptz not null default now()
);

create index if not exists credi_credit_case_events_case_created_idx
  on public.credi_credit_case_events(case_id, created_at asc);

alter table public.credi_credit_cases enable row level security;
alter table public.credi_credit_case_events enable row level security;

drop policy if exists credi_credit_cases_select_own on public.credi_credit_cases;
create policy credi_credit_cases_select_own
  on public.credi_credit_cases
  for select to authenticated
  using (applicant_user_id = (select auth.uid()));

drop policy if exists credi_credit_cases_insert_verified_store on public.credi_credit_cases;
create policy credi_credit_cases_insert_verified_store
  on public.credi_credit_cases
  for insert to authenticated
  with check (
    applicant_user_id = (select auth.uid())
    and exists (
      select 1
      from public.stores s
      where s.id = credi_credit_cases.store_id
        and s.vendor_id = (select auth.uid())
        and s.is_active is true
        and s.is_verified is true
    )
  );

drop policy if exists credi_credit_case_events_select_own on public.credi_credit_case_events;
create policy credi_credit_case_events_select_own
  on public.credi_credit_case_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.credi_credit_cases c
      where c.id = credi_credit_case_events.case_id
        and c.applicant_user_id = (select auth.uid())
    )
  );

revoke all on table public.credi_credit_cases from public, anon, authenticated;
revoke all on table public.credi_credit_case_events from public, anon, authenticated;
grant select, insert on table public.credi_credit_cases to authenticated;
grant select on table public.credi_credit_case_events to authenticated;
grant all on table public.credi_credit_cases to service_role;
grant all on table public.credi_credit_case_events to service_role;

create schema if not exists private;

create or replace function private.capture_credi_credit_case_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_actor_type text;
  v_event_type text;
begin
  v_actor := auth.uid();

  if v_actor is null then
    v_actor_type := 'system';
  elsif v_actor = new.applicant_user_id then
    v_actor_type := 'applicant';
  else
    v_actor_type := 'reviewer';
  end if;

  if tg_op = 'INSERT' then
    v_event_type := 'submitted';
    insert into public.credi_credit_case_events (
      case_id, event_type, previous_status, new_status, actor_user_id, actor_type
    ) values (
      new.id, v_event_type, null, new.status, v_actor, v_actor_type
    );
  elsif new.status is distinct from old.status then
    v_event_type := 'status_changed';
    insert into public.credi_credit_case_events (
      case_id, event_type, previous_status, new_status, actor_user_id, actor_type
    ) values (
      new.id, v_event_type, old.status, new.status, v_actor, v_actor_type
    );
  end if;

  return new;
end;
$function$;

revoke all on function private.capture_credi_credit_case_event() from public, anon, authenticated;

drop trigger if exists trg_credi_credit_case_audit on public.credi_credit_cases;
create trigger trg_credi_credit_case_audit
  after insert or update of status on public.credi_credit_cases
  for each row execute function private.capture_credi_credit_case_event();

comment on table public.credi_credit_cases is
  'Business credit request intake only. Every case requires human review; no automated approval, decline, score, or disbursement is represented here.';
comment on table public.credi_credit_case_events is
  'Append-only audit events for Credi business credit intake and status changes.';
comment on column public.credi_credit_cases.review_required is
  'Must remain true until a separately governed human review workflow is certified.';

commit;
