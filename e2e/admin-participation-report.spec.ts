import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { ParticipationReport } from '../lib/participation-report';

const competitionId = '22222222-2222-4222-8222-222222222222';
const report: ParticipationReport = {
  name: 'Fall Wellbeing Challenge',
  type: 'group',
  startAt: '2026-10-05T13:00:00Z',
  endAt: '2026-10-18T21:00:00Z',
  registered: 120,
  linkedProfiles: 102,
  participated: 84,
  completions: 72,
  activities: [
    {
      id: 'activity-1',
      title: 'Mindful campus walk',
      type: 'timed',
      duration: 10,
      journaling: true,
      assigned: true,
      completions: 72,
    },
  ],
  leaderboard: [
    { id: 'team-1', rank: 1, name: 'Charles River Crew', completions: 72, points: 3300 },
  ],
};

test('an organizer opens an ended competition report and downloads its PDF', async ({ page }) => {
  await page.addInitScript(() => {
    const user = { id: '11111111-1111-4111-8111-111111111111', email: 'organizer@bu.edu' };
    localStorage.setItem(
      'sb-127-auth-token',
      JSON.stringify({
        access_token: 'test-only-token',
        refresh_token: 'test-only-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user,
      }),
    );
  });
  await page.route('http://127.0.0.1:54321/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
    } else if (path.endsWith('/get_admin_participation_report')) {
      expect(route.request().postDataJSON()).toEqual({ p_competition_id: competitionId });
      await route.fulfill({ json: report, headers });
    } else if (path.endsWith('/competitions')) {
      await route.fulfill({
        headers,
        json: [
          {
            id: competitionId,
            name: report.name,
            competition_type: report.type,
            status: 'ended',
            start_at: report.startAt,
            end_at: report.endAt,
            participants: [{ count: 120 }],
            event_activities: [{ count: 1 }],
          },
        ],
      });
    } else {
      await route.fulfill({ headers: { ...headers, 'content-range': '*/0' }, json: [] });
    }
  });

  await page.goto(`/admin?competition=${competitionId}`);
  await page.getByRole('button', { name: 'View participation report' }).click();
  await expect(page).toHaveURL(/tab=report/);
  await expect(page.getByRole('heading', { name: 'Participation report' })).toBeVisible();
  await expect(
    page.getByText('70% of registered students completed at least one activity.'),
  ).toBeVisible();
  await expect(
    page.getByRole('row', { name: /Mindful campus walk Timed 10 min Optional 72/ }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Charles River Crew 72 3,300/ })).toBeVisible();

  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('fall-wellbeing-challenge-participation-report.pdf');
  const downloadedPath = await download.path();
  expect(downloadedPath).not.toBeNull();
  expect((await readFile(downloadedPath!)).subarray(0, 5).toString()).toBe('%PDF-');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Final team leaderboard' })).toBeVisible();
  await page.getByRole('button', { name: /Back to competition/ }).click();
  await expect(page.getByRole('button', { name: 'View participation report' })).toBeVisible();
});
