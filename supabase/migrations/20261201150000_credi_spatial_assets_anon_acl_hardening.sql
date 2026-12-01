-- Restrict anonymous mutations on the optional spatial asset table.
-- The table is present in Preview only today. This is a no-op until the
-- product_spatial_assets table exists, and does not change the public bucket.
begin;

do $$
begin
  if to_regclass('public.product_spatial_assets') is null then
    return;
  end if;

  execute 'revoke all privileges on table public.product_spatial_assets from public, anon';
  execute 'grant select on table public.product_spatial_assets to anon';
  execute 'grant select, insert, update, delete on table public.product_spatial_assets to authenticated';
end
$$;

do $contract$
begin
  if to_regclass('public.product_spatial_assets') is null then
    return;
  end if;

  if not (select relrowsecurity from pg_class where oid = 'public.product_spatial_assets'::regclass) then
    raise exception 'PRODUCT_SPATIAL_ASSETS_RLS_REQUIRED';
  end if;

  if has_table_privilege('anon','public.product_spatial_assets','INSERT')
     or has_table_privilege('anon','public.product_spatial_assets','UPDATE')
     or has_table_privilege('anon','public.product_spatial_assets','DELETE')
     or has_table_privilege('anon','public.product_spatial_assets','TRUNCATE')
     or has_table_privilege('anon','public.product_spatial_assets','REFERENCES')
     or has_table_privilege('anon','public.product_spatial_assets','TRIGGER') then
    raise exception 'PRODUCT_SPATIAL_ANON_MUTATION_PRIVILEGE_REMAINS';
  end if;

  if not has_table_privilege('anon','public.product_spatial_assets','SELECT') then
    raise exception 'PRODUCT_SPATIAL_PUBLIC_READ_GRANT_MISSING';
  end if;

  if not has_table_privilege('authenticated','public.product_spatial_assets','SELECT')
     or not has_table_privilege('authenticated','public.product_spatial_assets','INSERT')
     or not has_table_privilege('authenticated','public.product_spatial_assets','UPDATE')
     or not has_table_privilege('authenticated','public.product_spatial_assets','DELETE') then
    raise exception 'PRODUCT_SPATIAL_AUTHENTICATED_OWNER_GRANTS_MISSING';
  end if;
end
$contract$;

commit;
