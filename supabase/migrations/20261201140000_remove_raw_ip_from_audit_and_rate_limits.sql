-- Privacy correction: no raw client IPs in audit logs or distributed limiter keys.
-- Historical 016_audit.sql is immutable; remove its IP storage in a forward migration.
-- Existing audit IP values are dropped with the column.
-- Existing rate-limit keys are ephemeral counters; clear them because older keys may
-- contain raw IPv4/IPv6 text. Their windows are intentionally reset once.

begin;

alter table if exists public.audit_logs
  drop column if exists ip_address;

drop function if exists public.write_audit_log(
  text, text, text, uuid, text, inet, text, jsonb, jsonb, jsonb, boolean
);

create or replace function public.write_audit_log(
  p_action text,
  p_resource_type text default null,
  p_resource_id text default null,
  p_actor_user_id uuid default auth.uid(),
  p_request_id text default null,
  p_user_agent text default null,
  p_old_data jsonb default null,
  p_new_data jsonb default null,
  p_metadata jsonb default '{}'::jsonb,
  p_success boolean default true
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  audit_id uuid;
begin
  insert into public.audit_logs (
    actor_user_id,
    action,
    resource_type,
    resource_id,
    request_id,
    user_agent,
    old_data,
    new_data,
    metadata,
    success
  )
  values (
    p_actor_user_id,
    p_action,
    p_resource_type,
    p_resource_id,
    p_request_id,
    p_user_agent,
    p_old_data,
    p_new_data,
    coalesce(p_metadata, '{}'::jsonb),
    p_success
  )
  returning id into audit_id;

  return audit_id;
end;
$function$;

revoke all on function public.write_audit_log(
  text, text, text, uuid, text, text, jsonb, jsonb, jsonb, boolean
) from public, anon, authenticated;
grant execute on function public.write_audit_log(
  text, text, text, uuid, text, text, jsonb, jsonb, jsonb, boolean
) to service_role;

do $$
begin
  if to_regclass('public.api_rate_limits') is not null then
    execute 'delete from public.api_rate_limits';
  end if;
end
$$;

commit;
