-- Serialize activity completion and undo for each participant before changing
-- completion records, so the points total reflects every committed change.
create or replace function public.complete_activity_with_progress(
  p_profile_id uuid,
  p_competition_id uuid,
  p_activity_id uuid
)
returns table(participant_points integer, completed_count bigint, activity_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_participant uuid;
  v_points integer;
  v_type text;
  v_completion_type text;
begin
  select p.id, c.competition_type into v_participant, v_type
  from public.participants p
  join public.competitions c on c.id = p.competition_id
  where p.student_profile_id = p_profile_id
    and p.competition_id = p_competition_id
    and c.start_at <= now()
    and c.end_at > now()
  for update of p;

  if v_participant is null then
    raise exception 'This competition is not currently active';
  end if;
  if v_type = 'group' and not exists (
    select 1 from public.team_memberships where participant_id = v_participant
  ) then
    raise exception 'Wait for the organizer to assign you to a team';
  end if;

  select a.points, a.completion_type into v_points, v_completion_type
  from public.activities a
  join public.event_activities ea on ea.activity_id = a.id
  where ea.competition_id = p_competition_id
    and a.id = p_activity_id
    and a.is_active = true;

  if v_points is null then
    raise exception 'Activity is not available in this competition';
  end if;
  if v_completion_type = 'timed' then
    raise exception 'Start and finish the activity timer before completing this activity';
  end if;

  insert into public.activity_completions(
    competition_id,
    participant_id,
    activity_id,
    points_awarded
  ) values(
    p_competition_id,
    v_participant,
    p_activity_id,
    v_points
  )
  on conflict (competition_id, participant_id, activity_id) do nothing;

  update public.participants
  set points = (
    select coalesce(sum(points_awarded), 0)::integer
    from public.activity_completions
    where participant_id = v_participant
  )
  where id = v_participant;

  return query
  select p.points,
    (select count(distinct ac.activity_id)
     from public.activity_completions ac where ac.participant_id = v_participant),
    (select count(*)
     from (
       select ea.activity_id from public.event_activities ea
       where ea.competition_id = p_competition_id
       union
       select ac.activity_id from public.activity_completions ac
       where ac.participant_id = v_participant
     ) visible)
  from public.participants p where p.id = v_participant;
end;
$$;

create or replace function public.complete_timed_activity_with_progress(
  p_profile_id uuid,
  p_competition_id uuid,
  p_activity_id uuid,
  p_attempt_token uuid
)
returns table(participant_points integer, completed_count bigint, activity_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.timed_activity_attempts%rowtype;
  v_participant uuid;
  v_points integer;
  v_type text;
begin
  select ta.* into v_attempt
  from public.timed_activity_attempts ta
  join public.participants p on p.id = ta.participant_id
  where p.student_profile_id = p_profile_id
    and ta.competition_id = p_competition_id
    and ta.activity_id = p_activity_id
    and ta.attempt_token = p_attempt_token
    and ta.status = 'active'
  for update of ta;

  if v_attempt.id is null then
    raise exception 'This timed activity session is no longer active';
  end if;
  if v_attempt.paused_at is not null then
    raise exception 'Resume the activity timer before completing this activity';
  end if;
  if clock_timestamp() < v_attempt.ready_at then
    raise exception 'The activity timer is still running';
  end if;

  select p.id, c.competition_type
    into v_participant, v_type
  from public.participants p
  join public.competitions c on c.id = p.competition_id
  where p.id = v_attempt.participant_id
    and c.start_at <= clock_timestamp()
    and c.end_at > clock_timestamp()
  for update of p;

  if v_participant is null then
    raise exception 'This competition is not currently active';
  end if;
  if v_type = 'group' and not exists (
    select 1 from public.team_memberships where participant_id = v_participant
  ) then
    raise exception 'Wait for the organizer to assign you to a team';
  end if;

  select a.points into v_points
  from public.activities a
  join public.event_activities ea on ea.activity_id = a.id
  where ea.competition_id = p_competition_id
    and a.id = p_activity_id
    and a.is_active = true
    and a.completion_type = 'timed';

  if v_points is null then
    raise exception 'Activity is not available in this competition';
  end if;

  insert into public.activity_completions(
    competition_id,
    participant_id,
    activity_id,
    points_awarded
  ) values(
    p_competition_id,
    v_participant,
    p_activity_id,
    v_points
  )
  on conflict (competition_id, participant_id, activity_id) do nothing;

  update public.participants
  set points = (
    select coalesce(sum(points_awarded), 0)::integer
    from public.activity_completions
    where participant_id = v_participant
  )
  where id = v_participant;

  update public.timed_activity_attempts
  set status = 'completed'
  where id = v_attempt.id;

  return query
  select p.points,
    (select count(distinct ac.activity_id)
     from public.activity_completions ac where ac.participant_id = v_participant),
    (select count(*)
     from (
       select ea.activity_id from public.event_activities ea
       where ea.competition_id = p_competition_id
       union
       select ac.activity_id from public.activity_completions ac
       where ac.participant_id = v_participant
     ) visible)
  from public.participants p where p.id = v_participant;
end;
$$;


create function public.undo_activity_completion(
  p_profile_id uuid,
  p_competition_id uuid,
  p_activity_id uuid
)
returns table(participant_points integer, completed_count bigint, activity_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_participant uuid;
begin
  select p.id into v_participant
  from public.participants p
  join public.competitions c on c.id = p.competition_id
  where p.student_profile_id = p_profile_id
    and p.competition_id = p_competition_id
    and c.start_at <= clock_timestamp()
    and c.end_at > clock_timestamp()
    and c.status <> 'ended'
  for update of p;

  if v_participant is null then
    raise exception 'This competition is not currently active';
  end if;

  if not exists (
    select 1
    from public.event_activities ea
    join public.activities a on a.id = ea.activity_id
    where ea.competition_id = p_competition_id
      and a.id = p_activity_id
      and a.is_active
  ) then
    raise exception 'This activity is no longer available in the competition';
  end if;

  delete from public.activity_completions ac
  where ac.competition_id = p_competition_id
    and ac.participant_id = v_participant
    and ac.activity_id = p_activity_id;

  update public.participants p
  set points = (
    select coalesce(sum(ac.points_awarded), 0)::integer
    from public.activity_completions ac
    where ac.participant_id = v_participant
  )
  where p.id = v_participant;

  return query
  select p.points,
    (select count(distinct ac.activity_id)
     from public.activity_completions ac where ac.participant_id = v_participant),
    (select count(*)
     from (
       select ea.activity_id from public.event_activities ea
       where ea.competition_id = p_competition_id
       union
       select ac.activity_id from public.activity_completions ac
       where ac.participant_id = v_participant
     ) visible)
  from public.participants p where p.id = v_participant;
end;
$$;

revoke all on function public.undo_activity_completion(uuid, uuid, uuid) from public;
grant execute on function public.undo_activity_completion(uuid, uuid, uuid) to anon, authenticated;
