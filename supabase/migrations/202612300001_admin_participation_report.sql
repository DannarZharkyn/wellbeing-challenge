create function public.get_admin_participation_report(p_competition_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_competition public.competitions%rowtype;
  v_profile_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  select * into v_competition from public.competitions
  where id = p_competition_id and end_at <= now();
  if not found then
    raise exception 'Participation reports are available after the competition ends';
  end if;

  -- Use the same final standings as the student view, including an existing snapshot.
  if not exists (
    select 1 from public.competition_final_results where competition_id = p_competition_id
  ) then
    select student_profile_id into v_profile_id from public.participants
    where competition_id = p_competition_id and student_profile_id is not null
    limit 1;
    if v_profile_id is not null then
      perform public.get_final_competition_result(v_profile_id, p_competition_id);
    end if;
  end if;

  return (
    with completions as (
      select participant_id, activity_id
      from public.activity_completions
      where competition_id = p_competition_id
    ),
    activity_counts as (
      select activity_id, count(*) as completed from completions group by activity_id
    ),
    report_activities as (
      select ea.activity_id, true as assigned from public.event_activities ea
      where ea.competition_id = p_competition_id
      union all
      select ac.activity_id, false from activity_counts ac
      where not exists (
        select 1 from public.event_activities ea
        where ea.competition_id = p_competition_id and ea.activity_id = ac.activity_id
      )
    )
    select jsonb_build_object(
      'name', v_competition.name,
      'type', v_competition.competition_type,
      'startAt', v_competition.start_at,
      'endAt', v_competition.end_at,
      'registered', (select count(*) from public.participants where competition_id = p_competition_id),
      'linkedProfiles', (select count(*) from public.participants
        where competition_id = p_competition_id and student_profile_id is not null),
      'participated', (select count(distinct participant_id) from completions),
      'completions', (select count(*) from completions),
      'activities', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.id, 'title', a.title, 'type', a.completion_type,
          'duration', a.duration_minutes, 'journaling', a.journaling_enabled,
          'assigned', ra.assigned, 'completions', coalesce(ac.completed, 0)
        ) order by ra.assigned desc, a.title, a.id)
        from report_activities ra
        join public.activities a on a.id = ra.activity_id
        left join activity_counts ac on ac.activity_id = a.id
      ), '[]'::jsonb),
      'leaderboard', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', entity_id, 'rank', final_rank, 'name', display_name,
          'points', points, 'completions', completed_count
        ) order by final_rank, entity_id)
        from public.competition_final_results
        where competition_id = p_competition_id and points > 0
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.get_admin_participation_report(uuid) from public;
grant execute on function public.get_admin_participation_report(uuid) to authenticated;
