-- Extend Credi Spatial Engine provenance for Meshy text-to-3D preview/refine tasks.
-- This migration must be applied to an isolated environment only after its database backup is verified.
alter table public.product_spatial_assets
  drop constraint if exists product_spatial_assets_source_type_check;

alter table public.product_spatial_assets
  add constraint product_spatial_assets_source_type_check
  check (source_type in (
    'photo',
    'multi-image',
    'video',
    'manual',
    'text',
    'text-refine-creating',
    'text-refine'
  ));
