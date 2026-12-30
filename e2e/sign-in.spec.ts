import { expect, test, type Page } from '@playwright/test';

const supabaseUrl = 'http://127.0.0.1:54321/**';
const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

/** Answers every Supabase request, so nothing reaches a real database, and records the real calls. */
async function mockSupabase(page: Page, status: number, body: unknown) {
  const calls: string[] = [];
  await page.route(supabaseUrl, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    calls.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status, headers: corsHeaders, json: body });
  });
  return calls;
}

test('the student form explains what is missing and only accepts BU emails', async ({ page }) => {
  const calls = await mockSupabase(page, 200, null);
  await page.goto('/');
  const getStarted = page.getByRole('button', { name: 'Get Started' });

  await getStarted.click();
  await expect(page.getByText('Enter your first name.')).toBeVisible();
  await expect(page.getByText('Enter your last name.')).toBeVisible();
  await expect(page.getByText('Enter your BU email address.')).toBeVisible();
  await expect(page.getByText('Select your school or college.')).toBeVisible();
  await expect(page.getByLabel('First name')).toBeFocused();
  await expect(page.getByText('Select your school or college.')).toHaveCSS(
    'color',
    'rgb(180, 35, 24)',
  );
  for (const field of ['Email address', 'College'])
    await expect(page.getByLabel(field)).toHaveCSS('border-color', 'rgb(217, 45, 32)');

  await page.getByLabel('First name').fill('Avery');
  await expect(page.getByText('Enter your first name.')).toBeHidden();
  await page.getByLabel('Last name').fill('Tester');
  await page.getByLabel('College').click();
  await page.getByRole('option', { name: 'Kilachand Honors College' }).click();
  await expect(page.getByText('Select your school or college.')).toBeHidden();
  // The longest name must be cut off instead of stretching the form past a phone's screen.
  const { form, field } = await page.evaluate(() => ({
    form: document.querySelector('.registration-form')!.getBoundingClientRect().right,
    field: document.querySelector('.select-trigger')!.getBoundingClientRect().right,
  }));
  expect(field).toBeLessThan(form);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );

  await page.getByLabel('Email address').fill('avery@gmail.com');
  await getStarted.click();
  const emailError = page.getByText('Use your BU email address, such as name@bu.edu.');
  await expect(emailError).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeFocused();
  expect(calls).toEqual([]);

  await page.getByLabel('Email address').fill('avery@bumc.bu.edu');
  await expect(emailError).toBeHidden();
  await getStarted.click();
  await expect(page.getByRole('heading', { name: 'How you feel matters.' })).toBeVisible();
  expect(calls[0]).toBe('/rest/v1/rpc/find_student_profile_for_sign_in');
  expect(await page.getByRole('heading', { name: 'Participant Disclaimer' }).count()).toBe(0);
});

test('the admin form explains what is missing', async ({ page }) => {
  const calls = await mockSupabase(page, 200, null);
  await page.goto('/admin');
  const signIn = page.getByRole('button', { name: 'Sign in' });

  await signIn.click();
  await expect(page.getByText('Enter your email address.')).toBeVisible();
  await expect(page.getByText('Enter your password.')).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeFocused();

  await page.getByLabel('Email address').fill('admin');
  await expect(page.getByText('Enter a valid email address, such as name@bu.edu.')).toBeVisible();
  await page.getByLabel('Email address').fill('admin@bu.edu');
  await expect(page.locator('#admin-email-error')).toBeHidden();
  await signIn.click();
  await expect(page.getByLabel('Password')).toBeFocused();
  await page.getByLabel('Password').fill('secret');
  await expect(page.locator('.field-error')).toHaveCount(0);
  expect(calls).toEqual([]);
});

test('administrators see why a sign-in failed', async ({ page }) => {
  await mockSupabase(page, 400, {
    code: 400,
    error_code: 'invalid_credentials',
    msg: 'Invalid login credentials',
  });
  await page.goto('/admin');
  await page.getByLabel('Email address').fill('admin@bu.edu');
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();

  const alert = page.locator('.form-alert');
  await expect(alert).toHaveText('Incorrect email or password. Please try again.');
  await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Email address')).toHaveValue('admin@bu.edu');
  await page.getByLabel('Password').fill('another');
  await expect(alert).toBeHidden();

  await page.unroute(supabaseUrl);
  await page.route(supabaseUrl, (route) => route.abort());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(alert).toHaveText('We couldn’t sign you in right now. Please try again.');
});

/* Blocking the app's JavaScript freezes the page as it first appears, before React loads. */
test.describe('before React loads', () => {
  const studentForm = 'Start your wellbeing journey';
  const studentLoading = '.student-skeleton';
  const adminForm = 'Use your approved Student Wellbeing administrator account.';
  const adminLoading = '.admin-skeleton';

  test.beforeEach(async ({ page }) => {
    await page.route('**/_next/static/**/*.js*', (route) => route.abort());
    // The dev server hides the page until its JavaScript runs.
    await page.addInitScript(() => {
      new MutationObserver(() =>
        document.querySelector('style[data-next-hide-fouc]')?.remove(),
      ).observe(document, { childList: true, subtree: true });
    });
  });

  test('signed-out visitors see the sign-in form, not a loading screen', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(studentForm)).toBeVisible();
    await expect(page.locator(studentLoading)).toBeHidden();
    await page.goto('/admin');
    await expect(page.getByText(adminForm)).toBeVisible();
    await expect(page.locator(adminLoading)).toBeHidden();
  });

  test('a saved student session shows loading only on the student side', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('wellbeing-student-profile', '{}'));
    await page.goto('/');
    await expect(page.locator(studentLoading)).toBeVisible();
    await expect(page.getByText(studentForm)).toBeHidden();
    await page.goto('/admin');
    await expect(page.getByText(adminForm)).toBeVisible();
  });

  test('a saved administrator session shows loading only on the admin side', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('sb-127-auth-token', '{}'));
    await page.goto('/admin');
    await expect(page.locator(adminLoading)).toBeVisible();
    await expect(page.getByText(adminForm)).toBeHidden();
    await page.goto('/');
    await expect(page.getByText(studentForm)).toBeVisible();
  });
});

test('keeps what was typed before React loads', async ({ page }) => {
  await mockSupabase(page, 200, null);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await page.getByLabel('First name').fill('Avery');
  const getStarted = page.getByRole('button', { name: 'Get Started' });
  await expect(getStarted).toBeDisabled();
  release();
  await getStarted.click();
  await expect(page.getByText('Enter your last name.')).toBeVisible();
  await expect(page.getByText('Enter your first name.')).toBeHidden();
  await expect(page.getByLabel('First name')).toHaveValue('Avery');
});
