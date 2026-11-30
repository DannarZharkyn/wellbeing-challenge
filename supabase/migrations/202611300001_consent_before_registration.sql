-- Resolve returning students without creating or modifying a profile.
create function public.find_accepted_student_profile(
  p_first_name text, p_last_name text, p_email text
)
returns uuid
language sql stable security definer set search_path = public
as $$
  select sp.id
  from public.student_profiles sp
  where lower(trim(sp.email)) = lower(trim(p_email))
    and lower(trim(sp.first_name)) = lower(trim(p_first_name))
    and lower(trim(sp.last_name)) = lower(trim(p_last_name))
    and public.has_current_participant_terms_acceptance(sp.id)
  limit 1;
$$;

-- Both writes run in one transaction, including any invitation linking.
create function public.register_student_with_agreement(
  p_first_name text, p_last_name text, p_email text, p_college text,
  p_terms_version text, p_user_agent text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_profile_id uuid;
begin
  if p_terms_version is distinct from '2026-11-23-v1' then
    raise exception 'Please reload and accept the current participant agreement';
  end if;
  v_profile_id := public.register_student_profile(
    null, p_first_name, p_last_name, p_email, p_college
  );
  if not public.has_current_participant_terms_acceptance(v_profile_id) then
    perform public.accept_current_participant_terms(v_profile_id, p_user_agent);
  end if;
  return v_profile_id;
end;
$$;

revoke all on function public.find_accepted_student_profile(text,text,text) from public;
revoke all on function public.register_student_with_agreement(text,text,text,text,text,text) from public;
grant execute on function public.find_accepted_student_profile(text,text,text) to anon, authenticated;
grant execute on function public.register_student_with_agreement(text,text,text,text,text,text) to anon, authenticated;
