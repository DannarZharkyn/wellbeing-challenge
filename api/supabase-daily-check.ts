import { handleSchedule } from '@vercel/schedules';

export const POST = handleSchedule(async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase configuration is missing.');

  const endpoint = new URL('/rest/v1/rpc/list_public_individual_competitions?limit=1', url);
  const response = await fetch(endpoint, {
    headers: { apikey: key },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (response.body) await response.body.cancel();
  if (!response.ok) throw new Error(`Supabase read failed (HTTP ${response.status}).`);
  console.info('Supabase read succeeded.');
});
