-- Test the optional spatial table's client privilege boundary.
-- Run on disposable databases after all migrations.

do $$
begin
  if to_regclass('public.product_spatial_assets') is null then
    return;
  end if;

  if not (select relrowsecurity from pg_class where oid='public.product_spatial_assets'::regclass) then
    raise exception 'PRODUCT_SPATIAL_RLS_NOT_ENABLED';
  end if;

  if has_table_privilege('anon','public.product_spatial_assets','INSERT')
     or has_table_privilege('anon','public.product_spatial_assets','UPDATE')
     or has_table_privilege('anon','public.product_spatial_assets','DELETE') then
    raise exception 'ANON_MUST_NOT_MUTATE_PRODUCT_SPATIAL_ASSETS';
  end if;

  if not has_table_privilege('anon','public.product_spatial_assets','SELECT') then
    raise exception 'ANON_PUBLIC_READ_GRANT_MISSING';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='product_spatial_assets'
      and policyname='product_spatial_assets_read' and cmd='SELECT'
  ) then
    raise exception 'PRODUCT_SPATIAL_READ_POLICY_MISSING';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='product_spatial_assets'
      and policyname='product_spatial_assets_owner_insert' and cmd='INSERT'
  ) then
    raise exception 'PRODUCT_SPATIAL_OWNER_INSERT_POLICY_MISSING';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='product_spatial_assets'
      and policyname='product_spatial_assets_owner_update' and cmd='UPDATE'
  ) then
    raise exception 'PRODUCT_SPATIAL_OWNER_UPDATE_POLICY_MISSING';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='product_spatial_assets'
      and policyname='product_spatial_assets_owner_delete' and cmd='DELETE'
  ) then
    raise exception 'PRODUCT_SPATIAL_OWNER_DELETE_POLICY_MISSING';
  end if;
end
$$;
