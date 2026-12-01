-- Credi Spatial Engine: persistent 3D and depth assets with seller ownership.
create table if not exists public.product_spatial_assets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  asset_type text not null check (asset_type in ('model', 'depth')),
  source_type text check (source_type in ('photo', 'multi-image', 'video', 'manual')),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'succeeded', 'failed')),
  progress integer not null default 0 check (progress between 0 and 100),
  provider text not null,
  provider_task_id text,
  provider_endpoint text,
  asset_url text,
  thumbnail_url text,
  source_media jsonb not null default '[]'::jsonb check (jsonb_typeof(source_media) = 'array'),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists product_spatial_assets_product_idx
  on public.product_spatial_assets(product_id, created_at desc);
create index if not exists product_spatial_assets_owner_idx
  on public.product_spatial_assets(owner_id, created_at desc);
create unique index if not exists product_spatial_assets_provider_task_uidx
  on public.product_spatial_assets(provider, provider_task_id)
  where provider_task_id is not null;

alter table public.product_spatial_assets enable row level security;

grant select on public.product_spatial_assets to anon, authenticated;
grant insert, update, delete on public.product_spatial_assets to authenticated;

drop policy if exists product_spatial_assets_read on public.product_spatial_assets;
create policy product_spatial_assets_read
on public.product_spatial_assets
for select to anon, authenticated
using (
  owner_id = (select auth.uid())
  or (
    status = 'succeeded'
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  )
);

drop policy if exists product_spatial_assets_owner_insert on public.product_spatial_assets;
create policy product_spatial_assets_owner_insert
on public.product_spatial_assets
for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1
    from public.products p
    join public.stores s on s.id = p.store_id
    where p.id = product_id and s.vendor_id = (select auth.uid())
  )
);

drop policy if exists product_spatial_assets_owner_update on public.product_spatial_assets;
create policy product_spatial_assets_owner_update
on public.product_spatial_assets
for update to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.products p
    join public.stores s on s.id = p.store_id
    where p.id = product_id and s.vendor_id = (select auth.uid())
  )
)
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.products p
    join public.stores s on s.id = p.store_id
    where p.id = product_id and s.vendor_id = (select auth.uid())
  )
);

drop policy if exists product_spatial_assets_owner_delete on public.product_spatial_assets;
create policy product_spatial_assets_owner_delete
on public.product_spatial_assets
for delete to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.products p
    join public.stores s on s.id = p.store_id
    where p.id = product_id and s.vendor_id = (select auth.uid())
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-spatial',
  'product-spatial',
  true,
  52428800,
  array['model/gltf-binary', 'application/octet-stream', 'image/png']::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_spatial_objects_owner_select on storage.objects;
create policy product_spatial_objects_owner_select
on storage.objects for select to authenticated
using (
  bucket_id = 'product-spatial'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists product_spatial_objects_owner_insert on storage.objects;
create policy product_spatial_objects_owner_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-spatial'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists product_spatial_objects_owner_update on storage.objects;
create policy product_spatial_objects_owner_update
on storage.objects for update to authenticated
using (
  bucket_id = 'product-spatial'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
  bucket_id = 'product-spatial'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists product_spatial_objects_owner_delete on storage.objects;
create policy product_spatial_objects_owner_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'product-spatial'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
