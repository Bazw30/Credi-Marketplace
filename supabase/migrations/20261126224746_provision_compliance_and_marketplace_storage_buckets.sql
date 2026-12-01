insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
('marketplace-media','marketplace-media',true,524288000,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/aac','audio/flac','audio/m4a','audio/mp4','audio/mpeg','audio/ogg','audio/opus','audio/webm','audio/wav','audio/x-m4a','audio/x-wav']),
('kyc-documents','kyc-documents',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']),
('kyb-documents','kyb-documents',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='marketplace-media' AND public=true AND file_size_limit=524288000 AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/aac','audio/flac','audio/m4a','audio/mp4','audio/mpeg','audio/ogg','audio/opus','audio/webm','audio/wav','audio/x-m4a','audio/x-wav'] AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/aac','audio/flac','audio/m4a','audio/mp4','audio/mpeg','audio/ogg','audio/opus','audio/webm','audio/wav','audio/x-m4a','audio/x-wav']) THEN RAISE EXCEPTION 'STORAGE_BUCKET_CONFIGURATION_MISMATCH: marketplace-media'; END IF;
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='kyc-documents' AND public=false AND file_size_limit=10485760 AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp','application/pdf'] AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp','application/pdf']) THEN RAISE EXCEPTION 'STORAGE_BUCKET_CONFIGURATION_MISMATCH: kyc-documents'; END IF;
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='kyb-documents' AND public=false AND file_size_limit=10485760 AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp','application/pdf'] AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp','application/pdf']) THEN RAISE EXCEPTION 'STORAGE_BUCKET_CONFIGURATION_MISMATCH: kyb-documents'; END IF;
END;
$$;
