-- Supabase default function grants can include anon explicitly.
-- Keep the report RPC scoped to authenticated callers in addition to its admin check.
revoke execute on function public.get_admin_participation_report(uuid) from anon;
