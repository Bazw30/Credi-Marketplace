-- Credi Credit intake security contract.
-- Run after all migrations in a disposable Supabase test database.

do $$
declare
  v_rls boolean;
begin
  select c.relrowsecurity into v_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'credi_credit_cases';

  if coalesce(v_rls, false) is not true then
    raise exception 'CREDI_CREDIT_RLS_NOT_ENABLED';
  end if;

  if not has_table_privilege('authenticated', 'public.credi_credit_cases', 'SELECT') then
    raise exception 'CREDI_CREDIT_AUTHENTICATED_READ_GRANT_MISSING';
  end if;

  if has_table_privilege('authenticated', 'public.credi_credit_cases', 'INSERT')
     or has_table_privilege('authenticated', 'public.credi_credit_cases', 'UPDATE')
     or has_table_privilege('authenticated', 'public.credi_credit_cases', 'DELETE') then
    raise exception 'CREDI_CREDIT_CLIENT_DIRECT_MUTATION_MUST_BE_DENIED';
  end if;

  if has_table_privilege('anon', 'public.credi_credit_cases', 'SELECT')
     or has_table_privilege('anon', 'public.credi_credit_cases', 'INSERT') then
    raise exception 'CREDI_CREDIT_ANON_ACCESS_MUST_BE_DENIED';
  end if;

  if not has_table_privilege('service_role', 'public.credi_credit_cases', 'INSERT') then
    raise exception 'CREDI_CREDIT_SERVER_INSERT_GRANT_MISSING';
  end if;

  if has_function_privilege('authenticated', 'private.capture_credi_credit_case_event()', 'EXECUTE') then
    raise exception 'CREDI_CREDIT_AUDIT_TRIGGER_FUNCTION_MUST_NOT_BE_CALLABLE';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'credi_credit_cases'
      and column_name in ('credit_score','decision','raw_ip','ip_address','bank_account','card_number')
  ) then
    raise exception 'CREDI_CREDIT_INTAKE_CONTAINS_FORBIDDEN_OR_UNGOVERNED_FIELDS';
  end if;

  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'credi_credit_cases'
      and t.tgname = 'trg_credi_credit_case_audit' and not t.tgisinternal
  ) then
    raise exception 'CREDI_CREDIT_AUDIT_TRIGGER_MISSING';
  end if;
end
$$;
