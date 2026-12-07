import { expect, test } from '@playwright/test';

const profileId = '11111111-1111-4111-8111-111111111111';
const challenge = (id: string, name: string) => ({
  competition_id: id,
  name,
  competition_type: 'individual',
  status: 'active',
  start_at: '2026-11-01T14:00:00.000Z',
  end_at: '2099-12-31T22:00:00.000Z',
  activity_count: 1,
  completed_count: 1,
  points: 50,
});
const walking = challenge('22222222-2222-4222-8222-222222222222', 'Walking Challenge');
const reading = challenge(
  '33333333-3333-4333-8333-333333333333',
  'A Reading Challenge With a Name Too Long to Fit on a Phone Screen',
);

test('students switch challenges in the ranking', async ({ page }) => {
  await page.addInitScript(
    (id) =>
      localStorage.setItem(
        'wellbeing-student-profile',
        JSON.stringify({
          id,
          firstName: 'Avery',
          lastName: 'Tester',
          email: 'avery@bu.edu',
          college: 'School of Law',
        }),
      ),
    profileId,
  );
  // Every Supabase request is answered here, so nothing reaches a real database.
  await page.route('http://127.0.0.1:54321/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const rpc = new URL(route.request().url()).pathname.split('/').pop();
    let json: unknown = [];
    if (rpc === 'has_current_participant_terms_acceptance') json = true;
    if (rpc === 'list_student_enrollments') json = [walking, reading];
    if (rpc === 'get_individual_competition_leaderboard') {
      const onWalking = route.request().postDataJSON().p_competition_id === walking.competition_id;
      json = [
        {
          rank: 1,
          participant_id: profileId,
          display_name: onWalking ? 'Walking Winner' : 'Reading Winner',
          points: 50,
          completed_count: 1,
          is_current_student: false,
        },
      ];
    }
    await route.fulfill({ headers, json });
  });

  await page.goto('/ranking');
  const picker = page.getByLabel('Individual challenges');
  const winner = page.getByRole('article', { name: 'Place 1' });
  await expect(picker).toHaveText(walking.name);
  await expect(winner).toContainText('Walking Winner');

  await picker.click();
  await page.getByRole('option', { name: reading.name }).click();
  await expect(picker).toHaveText(reading.name);
  await expect(winner).toContainText('Reading Winner');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
});
