import { expect, test, type Page, type Route } from '@playwright/test';
import { studentProfileKey } from '../lib/saved-session';

const profileId = '11111111-1111-4111-8111-111111111111';
const competitionId = '22222222-2222-4222-8222-222222222222';
const activityId = '33333333-3333-4333-8333-333333333333';
const attemptToken = '44444444-4444-4444-8444-444444444444';

type JourneyState = {
  joined: boolean;
  completed: boolean;
  termsAccepted: boolean;
  spreadsheetInvited?: boolean;
  codeInvited?: boolean;
  failChallengeLookup?: boolean;
  journalingEnabled?: boolean;
  completionType?: string;
  beforeJournalLookup?: () => Promise<void>;
};

const competition = {
  id: competitionId,
  competition_id: competitionId,
  name: 'Playwright Wellbeing Challenge',
  description:
    'A safe browser-test challenge that never touches production data. This deliberately long description verifies that competition information stays compact before a student joins, while still allowing the student to expand and read every detail when they choose.',
  competition_type: 'individual',
  status: 'active',
  start_at: '2026-11-01T14:00:00.000Z',
  end_at: '2026-12-31T22:00:00.000Z',
  activity_count: 1,
  completed_count: 0,
  points: 0,
};

const disclaimer = 'Participation is voluntary.\n\nComplete activities honestly.';

const activity = {
  id: activityId,
  title: 'Take a ten-minute mindful walk',
  description: 'Walk without your phone and notice your surroundings.',
  dimension: 'Environmental',
  completion_type: 'timed',
  duration_minutes: 10,
  points: 50,
};

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'content-type': 'application/json',
};

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({ status: 200, headers: corsHeaders, body: JSON.stringify(body) });
}

async function mockStudentBackend(page: Page, state: JourneyState) {
  await page.route('http://127.0.0.1:54321/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }

    const rpc = new URL(route.request().url()).pathname.split('/').pop();
    switch (rpc) {
      case 'list_public_individual_competitions':
        if (state.failChallengeLookup) {
          await route.fulfill({
            status: 503,
            headers: corsHeaders,
            body: JSON.stringify({ message: 'Challenge lookup unavailable' }),
          });
          return;
        }
        await fulfillJson(route, state.joined ? [] : [competition]);
        return;
      case 'find_student_profile_for_sign_in':
        await fulfillJson(route, state.termsAccepted ? profileId : null);
        return;
      case 'get_competition_disclaimer':
        await fulfillJson(route, [{ disclaimer, accepted: state.termsAccepted }]);
        return;
      case 'list_student_spreadsheet_invitations':
        await fulfillJson(
          route,
          state.spreadsheetInvited && !state.termsAccepted ? [competition] : [],
        );
        return;
      case 'find_competition_by_code':
        await fulfillJson(
          route,
          state.codeInvited
            ? [
                {
                  competition_id: competitionId,
                  competition_name: competition.name,
                  competition_type: 'group',
                  team_name: null,
                },
              ]
            : [],
        );
        return;
      case 'accept_competition_disclaimer': {
        const acceptance = route.request().postDataJSON();
        expect(acceptance.p_competition_id).toBe(competitionId);
        expect(acceptance.p_disclaimer).toBe(disclaimer);
        expect(acceptance.p_mode).toBe(
          state.spreadsheetInvited ? 'enrolled' : state.codeInvited ? 'code' : 'individual',
        );
        state.termsAccepted = true;
        state.joined = true;
        await fulfillJson(route, profileId);
        return;
      }
      case 'get_student_profile':
        await fulfillJson(route, [
          {
            first_name: 'Avery',
            last_name: 'Tester',
            email: 'avery.tester@bu.edu',
            college: 'College of Arts & Sciences',
          },
        ]);
        return;
      case 'list_student_enrollments':
        await fulfillJson(
          route,
          state.joined
            ? [
                {
                  ...competition,
                  participant_id: profileId,
                  completed_count: state.completed ? 1 : 0,
                  points: state.completed ? 50 : 0,
                },
              ]
            : [],
        );
        return;
      case 'get_individual_competition_leaderboard':
        await fulfillJson(route, [
          {
            rank: 1,
            participant_id: profileId,
            display_name: 'Avery Tester',
            points: state.completed ? 50 : 0,
            completed_count: state.completed ? 1 : 0,
            is_current_student: true,
          },
        ]);
        return;
      case 'get_competition_join_preview':
        await fulfillJson(route, [
          {
            ...competition,
            participant_count: 4,
          },
        ]);
        return;
      case 'list_enrolled_activities':
        if (new URL(route.request().url()).searchParams.has('id')) {
          await state.beforeJournalLookup?.();
        }
        await fulfillJson(route, [
          {
            ...activity,
            completion_type: state.completionType ?? activity.completion_type,
            journaling_enabled: state.journalingEnabled ?? false,
            completed: state.completed,
            completed_at: state.completed ? '2026-11-18T17:00:00.000Z' : null,
          },
        ]);
        return;
      case 'start_timed_activity':
      case 'get_timed_activity_attempt':
        await fulfillJson(route, [
          {
            attempt_token: attemptToken,
            started_at: '2026-11-18T16:50:00.000Z',
            ready_at: '2026-11-18T17:00:00.000Z',
          },
        ]);
        return;
      case 'cancel_timed_activity':
        await fulfillJson(route, null);
        return;
      case 'undo_activity_completion':
        state.completed = false;
        await fulfillJson(route, [
          { participant_points: 0, completed_count: 0, activity_count: 1 },
        ]);
        return;
      case 'complete_timed_activity_with_progress':
        state.completed = true;
        await fulfillJson(route, [
          {
            participant_points: 50,
            completed_count: 1,
            activity_count: 1,
          },
        ]);
        return;
      default:
        await route.fulfill({
          status: 500,
          headers: corsHeaders,
          body: JSON.stringify({ message: `Unexpected test RPC: ${rpc}` }),
        });
    }
  });
}

test('a new student registers, joins a challenge, and completes an activity', async ({ page }) => {
  const state: JourneyState = {
    joined: false,
    completed: false,
    termsAccepted: false,
    failChallengeLookup: true,
  };
  page.on('pageerror', (error) => console.error(`Browser error: ${error.message}`));
  // The app stamps a new completion with the browser's current time, so freeze the clock at the
  // same instant the mocked backend returns; otherwise the date assertion only passes on Nov 18.
  await page.clock.setFixedTime(new Date('2026-11-18T17:00:00.000Z'));
  await mockStudentBackend(page, state);

  await page.goto('/ranking');

  await page.reload();
  await expect(
    page.locator('link[rel="preload"][as="image"][href="/home/sign-in-river.jpg"]').first(),
  ).toBeAttached();
  const background = await page.locator('.student-sign-in').evaluate((element) => {
    const style = getComputedStyle(element, '::before');
    return { image: style.backgroundImage, size: style.backgroundSize };
  });
  expect(background.image).toContain('/home/sign-in-river.jpg');
  expect(background.size).toContain('cover');
  const signInArtwork = page.locator('.registration-welcome img');
  await expect
    .poll(() =>
      signInArtwork.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
    )
    .toBe(true);
  const preload = page
    .locator('link[rel="preload"][as="image"][imagesrcset*="terrier-ribbon"]')
    .first();
  await expect(preload).toHaveAttribute(
    'imagesrcset',
    (await signInArtwork.getAttribute('srcset'))!,
  );

  await expect(page.getByRole('heading', { name: 'Start your wellbeing journey' })).toBeVisible();
  await page.getByLabel('First name').fill('Avery');
  await page.getByLabel('Last name').fill('Tester');
  await page.getByLabel('Email address').fill('avery.tester@bu.edu');
  await page.getByLabel('College').click();
  await page.getByRole('option', { name: 'College of Arts & Sciences' }).click();
  await expect(page.getByLabel('College')).toHaveText('College of Arts & Sciences');
  await page.getByRole('button', { name: /Get Started/i }).click();

  expect(state.termsAccepted).toBe(false);
  await expect(page.getByRole('heading', { name: 'Participant Disclaimer' })).toHaveCount(0);

  await expect(page.getByRole('heading', { name: 'How you feel matters.' })).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
  const homePhoto = page.getByAltText('Two students together on campus');
  await homePhoto.evaluate((photo) => photo.setAttribute('data-test-retained', 'true'));
  await page.getByRole('button', { name: 'Profile' }).last().click();
  await expect(homePhoto).toBeHidden();
  await page.getByRole('button', { name: 'Home' }).last().click();
  await expect(homePhoto).toBeVisible();
  await expect(homePhoto).toHaveAttribute('data-test-retained', 'true');
  const fitsViewport = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await expect.poll(fitsViewport).toBe(true);
  await page.getByRole('button', { name: /Discover challenges/ }).click();
  await expect(page).toHaveURL('/challenges');
  await expect(page.getByText('We couldn’t load challenges. Please try again.')).toBeVisible();
  await expect(
    page.getByText('There are no new individual challenges to join right now.'),
  ).toHaveCount(0);
  state.failChallengeLookup = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText('We couldn’t load challenges. Please try again.')).toHaveCount(0);
  await expect(
    page.getByText('Playwright Wellbeing Challenge').filter({ visible: true }),
  ).toBeVisible();

  const mobileNav = page.locator('.mobile-nav');
  await mobileNav.getByRole('button', { name: 'Ranking' }).click();
  const rankingHeading = page.getByRole('heading', {
    name: 'Ranking',
    exact: true,
    includeHidden: true,
  });
  await rankingHeading.evaluate((heading) => heading.setAttribute('data-test-retained', 'true'));
  await mobileNav.getByRole('button', { name: 'Challenges' }).click();
  await expect(rankingHeading).toBeHidden();
  await mobileNav.getByRole('button', { name: 'Ranking' }).click();
  await expect(rankingHeading).toBeVisible();
  await expect(rankingHeading).toHaveAttribute('data-test-retained', 'true');
  await mobileNav.getByRole('button', { name: 'Home' }).click();

  await page.getByRole('button', { name: /Discover challenges/ }).click();
  await page.getByRole('button', { name: 'View & Join' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Playwright Wellbeing Challenge' }),
  ).toBeVisible();
  await expect(page.getByText('4', { exact: true })).toBeVisible();
  const joinPreview = page.locator('.join-preview-modal');
  await expect(joinPreview.getByRole('button', { name: 'More', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join challenge' })).toBeVisible();
  await joinPreview.getByRole('button', { name: 'More', exact: true }).click();
  await expect(joinPreview.getByRole('button', { name: 'Show less' })).toBeVisible();
  await joinPreview.getByRole('button', { name: 'Show less' }).click();
  await page.getByRole('button', { name: 'Join challenge' }).click();

  await expect(page.getByRole('heading', { name: 'Participant Disclaimer' })).toBeVisible();
  await expect(page.getByText('Complete activities honestly.', { exact: false })).toBeVisible();
  expect(state.termsAccepted).toBe(false);
  expect(await page.evaluate((key) => localStorage.getItem(key), studentProfileKey)).toBeNull();
  const continueButton = page.getByRole('button', { name: 'Agree and continue' });
  await expect(continueButton).toBeDisabled();
  await page.getByRole('checkbox').check();
  await continueButton.click();

  await expect(page).toHaveURL('/challenges');
  await expect(page.getByRole('heading', { name: 'In progress' })).toBeVisible();
  await page.getByRole('button', { name: /Playwright Wellbeing Challenge/ }).click();

  await expect(page).toHaveURL(`/challenges/${competitionId}`);
  await mobileNav.getByRole('button', { name: 'Ranking' }).click();
  await expect(page.getByRole('heading', { name: 'No points scored yet' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Place 1' })).toHaveCount(0);
  await mobileNav.getByRole('button', { name: 'Challenges' }).click();
  await expect(page).toHaveURL(`/challenges/${competitionId}`);
  await expect.poll(fitsViewport).toBe(true);
  await expect
    .poll(() =>
      page
        .locator('.detail-stat-row img')
        .evaluateAll(
          (images) =>
            images.length === 3 &&
            images.every(
              (image) =>
                image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
            ),
        ),
    )
    .toBe(true);
  const dimensionToggle = page.getByRole('button', { name: /Environmental/ });
  await expect(dimensionToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('heading', { level: 3, name: 'Take a ten-minute mindful walk' }),
  ).toBeHidden();
  await dimensionToggle.click();
  await expect(dimensionToggle).toHaveAttribute('aria-expanded', 'true');
  const activityCard = page
    .getByRole('heading', { level: 3, name: 'Take a ten-minute mindful walk' })
    .locator('..')
    .locator('..');
  await expect(activityCard).toBeVisible();
  const activityButton = activityCard.getByRole('button');
  await activityButton.scrollIntoViewIfNeeded();
  const activityBounds = await activityButton.boundingBox();
  const navBounds = await page.locator('.mobile-nav').boundingBox();
  expect(activityBounds!.y + activityBounds!.height).toBeLessThanOrEqual(navBounds!.y);
  // An admin enables journaling after this student has already loaded the competition.
  state.journalingEnabled = true;
  await activityButton.click();

  await expect(
    page.getByRole('heading', { level: 2, name: 'Take a ten-minute mindful walk' }),
  ).toBeVisible();
  await expect(page.getByText('50 points')).toBeVisible();
  await page.getByRole('button', { name: 'Start activity' }).click();
  await expect(page.getByText('Activity time complete')).toBeVisible();
  await page.getByRole('button', { name: 'Journal in the app' }).click();
  await page.getByLabel('Your journal entry').fill('I noticed the trees changing color.');
  await page.getByRole('button', { name: 'Keep draft' }).click();
  await page.getByRole('button', { name: 'Finish activity' }).click();

  await expect(page.locator('.competition-detail').getByText('100%')).toBeVisible();
  await expect(page.getByText('Everything is completed!')).toBeVisible();
  await page.getByRole('button', { name: /Completed/ }).click();
  await expect(page.getByText(/Completed Nov 18, 2026/)).toBeVisible();

  await mobileNav.getByRole('button', { name: 'Ranking' }).click();
  await expect(page.getByRole('article', { name: 'Place 1' })).toContainText('50 pts');
  await page.getByRole('button', { name: 'Teams', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'You are not in a team challenge' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Individuals', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Place 1' })).toContainText('50 pts');

  await page.getByRole('button', { name: 'Profile' }).last().click();
  await expect(page).toHaveURL('/profile');
  const profileStats = page.locator('.student-profile-stats');
  await expect(profileStats.getByText('50', { exact: true })).toBeVisible();
  await expect(profileStats.getByText('Points', { exact: true })).toBeVisible();
  await expect(profileStats.getByText('1', { exact: true })).toHaveCount(2);

  await mobileNav.getByRole('button', { name: 'Challenges' }).click();
  await page.getByRole('button', { name: /^Completed/ }).click();
  await page.getByRole('button', { name: /Environmental/ }).click();
  const journalKey = `wellbeing:journal:${profileId}:${competitionId}:${activityId}`;
  await page.getByRole('button', { name: `View journal for ${activity.title}` }).click();
  await page.getByRole('button', { name: 'Read your journal entry' }).click();
  await expect(page.getByText('I noticed the trees changing color.')).toBeVisible();
  await page.getByRole('button', { name: 'Close journal' }).click();
  const undo = page.getByRole('button', {
    name: 'Undo completion for Take a ten-minute mindful walk',
  });
  page.once('dialog', (dialog) => dialog.dismiss());
  await undo.click();
  await expect(undo).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), journalKey)).not.toBeNull();
  page.once('dialog', (dialog) => dialog.accept());
  await undo.click();
  await expect(undo).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), journalKey)).toBeNull();
  await expect(page.locator('.competition-detail').getByText('0%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^To do/ }).click();
  await expect(page.getByRole('heading', { name: 'Take a ten-minute mindful walk' })).toBeVisible();
});

for (const enrollment of ['spreadsheet', 'code']) {
  test(`shows the competition disclaimer for ${enrollment} enrollment`, async ({ page }) => {
    const state: JourneyState = {
      joined: false,
      completed: false,
      termsAccepted: false,
      spreadsheetInvited: enrollment === 'spreadsheet',
      codeInvited: enrollment === 'code',
    };
    await page.clock.setFixedTime(new Date('2026-11-18T17:00:00.000Z'));
    await mockStudentBackend(page, state);
    await page.goto('/');
    await page.getByLabel('First name').fill('Avery');
    await page.getByLabel('Last name').fill('Tester');
    await page.getByLabel('Email address').fill('avery.tester@bu.edu');
    await page.getByLabel('College').click();
    await page.getByRole('option', { name: 'College of Arts & Sciences' }).click();
    await page.getByRole('button', { name: /Get Started/i }).click();
    await page.getByRole('button', { name: /Discover challenges/ }).click();

    if (enrollment === 'spreadsheet') {
      await page.getByRole('button', { name: /Individual Playwright Wellbeing Challenge/ }).click();
    } else {
      await page.getByRole('button', { name: 'Enter Code', exact: true }).click();
      const codeDialog = page.getByRole('dialog', { name: 'Enter code' });
      await codeDialog.getByRole('textbox').fill('ABC123');
      await codeDialog.getByRole('button', { name: 'Continue', exact: true }).click();
      await codeDialog.getByRole('button', { name: 'Join competition' }).click();
    }

    await expect(page.getByRole('heading', { name: 'Participant Disclaimer' })).toBeVisible();
    await expect(page.getByText('Complete activities honestly.', { exact: false })).toBeVisible();
    expect(state.termsAccepted).toBe(false);
    expect(await page.evaluate((key) => localStorage.getItem(key), studentProfileKey)).toBeNull();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Agree and continue' }).click();
    await expect(page.getByRole('heading', { name: 'Participant Disclaimer' })).toHaveCount(0);
    await expect.poll(() => state.termsAccepted).toBe(true);
    if (enrollment === 'spreadsheet') {
      await expect(
        page.getByRole('heading', { name: competition.name, exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole('heading', { name: competition.name, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Participant Disclaimer' })).toHaveCount(0);
    }
  });
}

for (const completionType of ['daily_check_in', 'timed']) {
  test(`waits for the current journaling setting for ${completionType}`, async ({ page }) => {
    const state: JourneyState = {
      joined: true,
      completed: false,
      termsAccepted: true,
      journalingEnabled: true,
      completionType,
    };
    await page.clock.setFixedTime(new Date('2026-11-18T17:00:00.000Z'));
    await page.addInitScript(
      ({ key, id }) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            id,
            firstName: 'Avery',
            lastName: 'Tester',
            email: 'avery.tester@bu.edu',
            college: 'College of Arts & Sciences',
          }),
        );
      },
      { key: studentProfileKey, id: profileId },
    );
    await mockStudentBackend(page, state);
    await page.goto(`/challenges/${competitionId}`);
    await page.getByRole('button', { name: /Environmental/ }).click();

    for (const enabled of [false, true]) {
      state.journalingEnabled = enabled;
      let releaseLookup!: () => void;
      const responseGate = new Promise<void>((resolve) => {
        releaseLookup = resolve;
      });
      state.beforeJournalLookup = () => responseGate;
      const lookup = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname.endsWith('/list_enrolled_activities') && url.searchParams.has('id');
      });
      try {
        await page.getByRole('button', { name: `View ${activity.title}`, exact: true }).click();
        if (completionType === 'timed') {
          await page.getByRole('button', { name: 'Start activity' }).click();
          await expect(page.getByRole('button', { name: 'Finish activity' })).toBeVisible();
        } else {
          await expect(page.getByRole('button', { name: 'Complete activity' })).toBeVisible();
        }
        await expect(page.getByRole('button', { name: 'Journal in the app' })).toHaveCount(0);
      } finally {
        releaseLookup();
      }
      await lookup;
      const journalButton = page.getByRole('button', { name: 'Journal in the app' });
      if (enabled) await expect(journalButton).toBeVisible();
      else await expect(journalButton).toHaveCount(0);
      if (completionType === 'timed') page.once('dialog', (dialog) => dialog.accept());
      await page.getByRole('button', { name: 'Close activity' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });
}

test('administrators sign in at /admin, with no link to the student side', async ({ page }) => {
  await page.goto('/admin');

  await expect(page.getByText('ADMINISTRATOR ACCESS', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
  await expect(page.locator('a[href="/"]')).toHaveCount(0);
});
