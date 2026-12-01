-- Verify the private KYC helper rejects NULL input and remains inaccessible.
do $$
declare
  def text;
begin
  if to_regprocedure('private.submit_kyc_identity(text,text,text,jsonb)') is null then
    raise exception 'KYC_PRIVATE_HELPER_MISSING';
  end if;

  def := pg_get_functiondef('private.submit_kyc_identity(text,text,text,jsonb)'::regprocedure);

  if position('p_documents is null' in lower(def)) = 0
     or position('is distinct from ''array''' in lower(def)) = 0
     or position('p_document_type is null' in lower(def)) = 0 then
    raise exception 'KYC_NULL_INPUT_GUARD_MISSING';
  end if;

  if has_function_privilege('anon','private.submit_kyc_identity(text,text,text,jsonb)','EXECUTE')
     or has_function_privilege('authenticated','private.submit_kyc_identity(text,text,text,jsonb)','EXECUTE') then
    raise exception 'KYC_PRIVATE_HELPER_MUST_NOT_BE_CLIENT_CALLABLE';
  end if;

  if not has_function_privilege('authenticated','public.submit_kyc_identity(text,text,text,jsonb)','EXECUTE') then
    raise exception 'KYC_PUBLIC_WRAPPER_AUTH_GRANT_MISSING';
  end if;

  if has_function_privilege('anon','public.submit_kyc_identity(text,text,text,jsonb)','EXECUTE') then
    raise exception 'KYC_PUBLIC_WRAPPER_ANON_ACCESS_MUST_BE_DENIED';
  end if;
end
$$;
