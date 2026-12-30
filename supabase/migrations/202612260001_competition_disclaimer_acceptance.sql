-- Preserve historical platform acceptances. New acceptances are scoped to a competition
-- and retain the exact snapshot displayed to the student.
create table public.competition_disclaimer_acceptances (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  student_profile_id uuid not null references public.student_profiles(id) on delete cascade,
  disclaimer_snapshot text not null,
  accepted_at timestamptz not null default clock_timestamp(),
  primary key (competition_id, student_profile_id)
);
alter table public.competition_disclaimer_acceptances enable row level security;
create policy "Admins view competition disclaimer acceptances"
  on public.competition_disclaimer_acceptances for select to authenticated
  using (public.is_admin());
grant select on public.competition_disclaimer_acceptances to authenticated;

-- Consolidate the existing administrator wording once, without discarding either text.
update public.platform_templates disclaimer
set content = concat_ws(E'\n\n', nullif(btrim(disclaimer.content), ''),
  nullif(btrim(rules.content), btrim(disclaimer.content)))
from public.platform_templates rules
where disclaimer.template_key = 'participant_disclaimer'
  and rules.template_key = 'participant_rules';

create function public.competition_disclaimer_text(p_competition public.competitions)
returns text language sql stable set search_path = public as $$
  select concat_ws(E'\n\n', nullif(btrim(p_competition.disclaimer), ''),
    nullif(nullif(btrim(p_competition.rules), ''), btrim(p_competition.disclaimer)));
$$;

-- Freeze the fallback on the competition itself, including for older competitions.
update public.competitions c
set disclaimer = t.content
from public.platform_templates t
where t.template_key = 'participant_disclaimer'
  and public.competition_disclaimer_text(c) = '';

create function public.prevent_started_competition_disclaimer_edit()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.start_at <= now() and
    (new.disclaimer is distinct from old.disclaimer or new.rules is distinct from old.rules)
  then
    raise exception 'The participant disclaimer is locked after the competition starts';
  end if;
  return new;
end;
$$;

create trigger lock_started_competition_disclaimer
before update on public.competitions
for each row execute function public.prevent_started_competition_disclaimer_edit();

create function public.find_student_profile_for_sign_in(p_first_name text, p_last_name text, p_email text)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.student_profiles
  where lower(trim(email)) = lower(trim(p_email))
    and lower(trim(first_name)) = lower(trim(p_first_name))
    and lower(trim(last_name)) = lower(trim(p_last_name))
  limit 1;
$$;

create function public.list_student_spreadsheet_invitations(p_first_name text, p_last_name text, p_email text)
returns table(competition_id uuid, name text, description text, competition_type text,
  status text, start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct c.id,c.name,c.description,c.competition_type,c.status,c.start_at,c.end_at
  from public.participants p join public.competitions c on c.id = p.competition_id
  where p.enrollment_source = 'spreadsheet' and p.student_profile_id is null
    and lower(trim(p.email)) = lower(trim(p_email))
    and lower(trim(p.invited_first_name)) = lower(trim(p_first_name))
    and lower(trim(p.invited_last_name)) = lower(trim(p_last_name))
  order by c.start_at;
$$;

create function public.get_competition_disclaimer(p_competition_id uuid, p_profile_id uuid)
returns table(disclaimer text, accepted boolean)
language sql stable security definer set search_path = public as $$
  select public.competition_disclaimer_text(c),
    exists (select 1 from public.competition_disclaimer_acceptances a
      where a.competition_id = c.id and a.student_profile_id = p_profile_id
        and a.disclaimer_snapshot = public.competition_disclaimer_text(c))
  from public.competitions c
  where c.id = p_competition_id;
$$;

create function public.accept_competition_disclaimer(
  p_competition_id uuid, p_disclaimer text, p_profile_id uuid,
  p_mode text, p_code text default null, p_first_name text default null,
  p_last_name text default null, p_email text default null, p_college text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_competition public.competitions%rowtype;
  v_profile_id uuid := p_profile_id;
  v_disclaimer text;
  v_link_invitation boolean := false;
begin
  select * into v_competition from public.competitions where id = p_competition_id for share;
  if not found then raise exception 'Competition not found'; end if;
  v_disclaimer := public.competition_disclaimer_text(v_competition);
  if v_disclaimer = '' or p_disclaimer is distinct from v_disclaimer then
    raise exception 'The disclaimer has changed. Reopen it and review the current text.';
  end if;

  if p_mode = 'enrolled' then
    if not exists (select 1 from public.participants p
      where p.competition_id = p_competition_id and p.student_profile_id = p_profile_id)
    then
      if not exists (select 1 from public.participants p
        where p.competition_id = p_competition_id and p.student_profile_id is null
          and p.enrollment_source = 'spreadsheet'
          and lower(trim(p.email)) = lower(trim(p_email))
          and lower(trim(p.invited_first_name)) = lower(trim(p_first_name))
          and lower(trim(p.invited_last_name)) = lower(trim(p_last_name))
          and (p_profile_id is null or exists (
            select 1 from public.student_profiles sp where sp.id = p_profile_id
              and lower(trim(sp.email)) = lower(trim(p.email))
              and lower(trim(sp.first_name)) = lower(trim(p.invited_first_name))
              and lower(trim(sp.last_name)) = lower(trim(p.invited_last_name))
          ))
      ) then raise exception 'You are not enrolled in this competition'; end if;
      v_link_invitation := true;
    end if;
  elsif p_mode = 'code' then
    if not exists (select 1 from public.find_competition_by_code(p_code) f
      where f.competition_id = p_competition_id) then
      raise exception 'Invitation code is not valid for this competition';
    end if;
  elsif p_mode is distinct from 'individual' then
    raise exception 'Invalid enrollment mode';
  end if;

  if v_profile_id is null then
    if coalesce(trim(p_first_name), '') = '' or coalesce(trim(p_last_name), '') = ''
      or coalesce(trim(p_college), '') = ''
      or coalesce(trim(p_email), '') !~* '^[^@[:space:]]+@([a-z0-9-]+\.)*bu\.edu$'
    then raise exception 'Complete all registration fields with a BU email'; end if;
    v_profile_id := public.register_student_profile(null, p_first_name, p_last_name, p_email, p_college);
  end if;

  if v_link_invitation then
    update public.participants p
    set student_profile_id = v_profile_id
    where p.competition_id = p_competition_id and p.student_profile_id is null
      and p.enrollment_source = 'spreadsheet'
      and lower(trim(p.email)) = lower(trim(p_email))
      and lower(trim(p.invited_first_name)) = lower(trim(p_first_name))
      and lower(trim(p.invited_last_name)) = lower(trim(p_last_name));
    if not exists (select 1 from public.participants p where p.competition_id = p_competition_id
      and p.student_profile_id = v_profile_id) then
      raise exception 'The spreadsheet invitation could not be linked';
    end if;
  elsif p_mode = 'individual' then
    perform public.join_individual_competition(v_profile_id, p_competition_id);
  elsif p_mode = 'code' then
    perform public.join_competition_by_code(v_profile_id, p_code);
  end if;

  insert into public.competition_disclaimer_acceptances(competition_id, student_profile_id, disclaimer_snapshot)
  values (p_competition_id, v_profile_id, v_disclaimer)
  on conflict (competition_id, student_profile_id) do update
    set disclaimer_snapshot = excluded.disclaimer_snapshot, accepted_at = clock_timestamp()
    where competition_disclaimer_acceptances.disclaimer_snapshot is distinct from excluded.disclaimer_snapshot;
  return v_profile_id;
end;
$$;

revoke all on function public.find_student_profile_for_sign_in(text,text,text),
  public.list_student_spreadsheet_invitations(text,text,text),
  public.get_competition_disclaimer(uuid,uuid),
  public.accept_competition_disclaimer(uuid,text,uuid,text,text,text,text,text,text) from public;
grant execute on function public.find_student_profile_for_sign_in(text,text,text),
  public.list_student_spreadsheet_invitations(text,text,text),
  public.get_competition_disclaimer(uuid,uuid),
  public.accept_competition_disclaimer(uuid,text,uuid,text,text,text,text,text,text) to anon, authenticated;
