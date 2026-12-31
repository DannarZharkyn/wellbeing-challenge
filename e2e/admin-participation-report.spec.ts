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

test('an organizer opens the ended competition PDF in a new tab', async ({ page }) => {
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
  let releaseReport!: () => void;
  const reportGate = new Promise<void>((resolve) => {
    releaseReport = resolve;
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
      await reportGate;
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

  await page.goto(`/admin?competition=${competitionId}&tab=overview`);
  const reportButton = page.getByRole('button', { name: 'View participation report' });
  const editButton = page.getByRole('button', { name: 'Edit competition', exact: true });
  await expect(reportButton).toBeVisible();
  const reportBox = (await reportButton.boundingBox())!;
  const editBox = (await editButton.boundingBox())!;
  expect(reportBox.y + reportBox.height).toBeLessThanOrEqual(editBox.y);
  expect(reportBox.width).toBeLessThanOrEqual(160);

  const opened = page.context().waitForEvent('page');
  await reportButton.click();
  const pdfTab = await opened;
  // Headless Chromium hands inline PDF navigations to its download handler.
  const download = pdfTab.waitForEvent('download');
  releaseReport();
  const pdf = await download;
  expect(pdf.url()).toMatch(/^blob:/);
  expect((await readFile((await pdf.path())!)).subarray(0, 5).toString()).toBe('%PDF-');
  await expect(page).toHaveURL(/tab=overview$/);
  await expect(page.getByRole('heading', { name: report.name, exact: true })).toBeVisible();
  await pdfTab.close();
});
