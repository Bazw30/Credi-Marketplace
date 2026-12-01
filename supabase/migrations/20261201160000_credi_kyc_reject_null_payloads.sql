-- Reject NULL/unknown KYC input types explicitly.
-- SQL three-valued logic makes "jsonb_typeof(NULL) <> 'array'" evaluate to NULL,
-- which does not enter an IF branch. IS DISTINCT FROM closes that gap.
begin;

create or replace function private.submit_kyc_identity(
  p_country text,
  p_document_type text,
  p_document_number text,
  p_documents jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  u uuid := (select auth.uid());
  v_case_id uuid;
  req text[] := ARRAY['id_front','id_back','profile_photo','left_photo','right_photo'];
  typ text;
  path text;
  mime text;
  sz bigint;
  rl record;
  x jsonb;
  meta jsonb;
  cnt int;
  v_case public.kyc_cases;
begin
  if u is null then raise exception 'UNAUTHORIZED' using errcode='42501'; end if;

  select * into rl
  from public.consume_api_rate_limit('kyc_submit:'||u::text,3,3600);
  if not rl.allowed then raise exception 'RATE_LIMITED' using errcode='42900'; end if;

  if p_country is null or upper(trim(p_country)) !~ '^[A-Z]{2}$' then
    raise exception 'INVALID_COUNTRY';
  end if;
  if p_document_type is null or p_document_type not in ('id_card','passport','drivers_license') then
    raise exception 'INVALID_DOCUMENT_TYPE';
  end if;
  if p_document_number is null
     or char_length(trim(p_document_number))<3
     or char_length(trim(p_document_number))>80 then
    raise exception 'INVALID_DOCUMENT_NUMBER';
  end if;
  if p_documents is null
     or jsonb_typeof(p_documents) is distinct from 'array'
     or jsonb_array_length(p_documents)<>5 then
    raise exception 'INVALID_DOCUMENTS';
  end if;

  select * into v_case
  from public.kyc_cases
  where user_id=u
  order by created_at desc,id desc
  limit 1
  for update;

  if found and v_case.status in ('approved','under_review','submitted') then
    raise exception 'KYC_CASE_ALREADY_IN_REVIEW';
  end if;

  foreach typ in array req loop
    select count(*) into cnt
    from jsonb_array_elements(p_documents) x
    where x->>'type'=typ;
    if cnt<>1 then raise exception 'DUPLICATE_OR_MISSING_KYC_FILE'; end if;
  end loop;

  for x in select value from jsonb_array_elements(p_documents) loop
    typ:=x->>'type';
    if typ<>all(req) then raise exception 'INVALID_KYC_FILE_TYPE'; end if;
    path:=trim(x->>'path');
    if char_length(path)<1 or char_length(path)>512 then raise exception 'INVALID_KYC_FILE'; end if;
    if position('..' in path)>0 or left(path,1)='/' then raise exception 'INVALID_KYC_FILE_PATH'; end if;

    select so.metadata into meta
    from storage.objects so
    where so.bucket_id='kyc-documents'
      and so.name=path
      and (so.owner_id=u::text or so.owner=u)
      and coalesce(so.is_delete_marker,false)=false
    limit 1;
    if meta is null then raise exception 'REQUIRED_KYC_FILE_MISSING_OR_NOT_OWNED'; end if;

    mime:=lower(coalesce(meta->>'mimetype',meta->>'mime_type',''));
    if mime not in ('image/jpeg','image/png','image/webp','application/pdf') then
      raise exception 'INVALID_KYC_FILE';
    end if;
    if mime='application/pdf' and typ not in ('id_front','id_back','passport','drivers_license') then
      raise exception 'INVALID_KYC_FILE';
    end if;

    sz:=nullif(meta->>'size','')::bigint;
    if sz is null or sz<1 or sz>10485760 then raise exception 'INVALID_KYC_FILE'; end if;
    if coalesce(x->>'mime_type','')<>'' and lower(trim(x->>'mime_type'))<>mime then
      raise exception 'KYC_MIME_MISMATCH';
    end if;
    if coalesce(x->>'size_bytes','')<>'' and trim(x->>'size_bytes')<>(meta->>'size') then
      raise exception 'KYC_SIZE_MISMATCH';
    end if;
  end loop;

  if v_case.id is null or v_case.status in ('rejected','expired') then
    insert into public.kyc_cases(user_id,status,country,document_type,document_number,submitted_at)
    values(u,'submitted',upper(trim(p_country)),p_document_type,trim(p_document_number),now())
    returning id into v_case_id;
  else
    v_case_id:=v_case.id;
    update public.kyc_cases
    set status='submitted',
        country=upper(trim(p_country)),
        document_type=p_document_type,
        document_number=trim(p_document_number),
        submitted_at=now(),
        updated_at=now(),
        rejection_reason=null
    where id=v_case_id and user_id=u;
    delete from public.kyc_documents where kyc_documents.case_id=v_case_id;
  end if;

  for x in select value from jsonb_array_elements(p_documents) loop
    typ:=x->>'type';
    path:=trim(x->>'path');
    select so.metadata into meta
    from storage.objects so
    where so.bucket_id='kyc-documents'
      and so.name=path
      and (so.owner_id=u::text or so.owner=u)
      and coalesce(so.is_delete_marker,false)=false
    limit 1;
    mime:=lower(coalesce(meta->>'mimetype',meta->>'mime_type',''));
    sz:=(meta->>'size')::bigint;
    insert into public.kyc_documents(case_id,document_type,storage_path,mime_type,size_bytes)
    values(v_case_id,typ,path,mime,sz);
  end loop;

  return v_case_id;
end;
$function$;

revoke all on function private.submit_kyc_identity(text,text,text,jsonb) from public,anon,authenticated;

do $contract$
declare
  def text := pg_get_functiondef('private.submit_kyc_identity(text,text,text,jsonb)'::regprocedure);
begin
  if position('p_documents is null' in lower(def))=0
     or position('is distinct from ''array''' in lower(def))=0
     or position('p_document_type is null' in lower(def))=0 then
    raise exception 'KYC_NULL_INPUT_GUARD_MISSING';
  end if;
  if has_function_privilege('anon','private.submit_kyc_identity(text,text,text,jsonb)','EXECUTE')
     or has_function_privilege('authenticated','private.submit_kyc_identity(text,text,text,jsonb)','EXECUTE') then
    raise exception 'KYC_PRIVATE_HELPER_EXPOSED';
  end if;
end;
$contract$;

commit;
