drop function if exists public.list_enrolled_activities(uuid,uuid);
create function public.list_enrolled_activities(p_profile_id uuid,p_competition_id uuid)
returns table(id uuid,title text,description text,dimension text,completion_type text,duration_minutes integer,points integer,completed boolean,completed_at timestamptz,journaling_enabled boolean)
language sql stable security definer set search_path = public as $$
  select a.id,a.title,a.description,a.dimension,a.completion_type,a.duration_minutes,a.points,
    (history.completed_at is not null),history.completed_at,a.journaling_enabled
  from public.participants p
  join public.activities a on (
    exists(select 1 from public.event_activities ea where ea.competition_id=p.competition_id and ea.activity_id=a.id)
    or exists(select 1 from public.activity_completions ac where ac.participant_id=p.id and ac.activity_id=a.id)
  )
  left join lateral (
    select ac.completed_at from public.activity_completions ac
    where ac.participant_id=p.id and ac.competition_id=p_competition_id and ac.activity_id=a.id
    order by ac.completed_at desc limit 1
  ) history on true
  where p.student_profile_id=p_profile_id and p.competition_id=p_competition_id
    and (a.is_active=true or history.completed_at is not null)
  order by a.dimension,a.title;
$$;
revoke all on function public.list_enrolled_activities(uuid,uuid) from public;
grant execute on function public.list_enrolled_activities(uuid,uuid) to anon,authenticated;
