-- Verify the active Credi schema and audit RPC no longer persist raw IP addresses.
-- Historical migration 016 is intentionally immutable; this test targets current schema.

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'audit_logs'
      and column_name = 'ip_address'
  ) then
    raise exception 'RAW_IP_AUDIT_COLUMN_STILL_EXISTS';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join unnest(coalesce(p.proargnames, array[]::text[])) as arg_name
    where n.nspname = 'public'
      and p.proname = 'write_audit_log'
      and arg_name = 'p_ip_address'
  ) then
    raise exception 'RAW_IP_AUDIT_RPC_ARGUMENT_STILL_EXISTS';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.write_audit_log(text,text,text,uuid,text,text,jsonb,jsonb,jsonb,boolean)',
    'EXECUTE'
  ) then
    null;
  else
    raise exception 'AUTHENTICATED_MUST_NOT_EXECUTE_AUDIT_WRITER';
  end if;

  if not has_function_privilege(
    'service_role',
    'public.write_audit_log(text,text,text,uuid,text,text,jsonb,jsonb,jsonb,boolean)',
    'EXECUTE'
  ) then
    raise exception 'SERVICE_ROLE_AUDIT_WRITER_GRANT_MISSING';
  end if;

  if to_regclass('public.api_rate_limits') is not null then
    if exists (
      select 1 from public.api_rate_limits
      where key ~ '(^|:)([0-9]{1,3}[.]){3}[0-9]{1,3}(:|$)'
         or key ~* '(^|:)([0-9a-f]{1,4}:){2,}[0-9a-f]{0,4}($|:)'
    ) then
      raise exception 'RAW_IP_FOUND_IN_RATE_LIMIT_KEYS';
    end if;
  end if;
end
$$;
