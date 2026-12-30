-- Apply after the production app uses accept_competition_disclaimer.
-- Enrollment must go through the transaction that records acceptance.
revoke execute on function public.join_individual_competition(uuid,uuid),
  public.join_group_competition(uuid,text), public.join_competition_by_code(uuid,text)
  from anon, authenticated;
