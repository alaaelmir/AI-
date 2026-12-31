// Browser e2e: log in with the dedicated test account, add a course, see it listed.
// Registration is not covered: it would leave a new auth user behind on every run.
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const code = `E2E ${Date.now()}`;

test.skip(!email || !password, 'E2E_EMAIL / E2E_PASSWORD not set');

test.afterAll(async () => {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !email || !password) return;
  const db = createClient(url, key, { auth: { persistSession: false } });
  await db.auth.signInWithPassword({ email, password });
  await db.from('courses').delete().eq('code', code);
});

test('login, then add a course', async ({ page }) => {
  await page.goto('/');
  await page.getByPlaceholder('you@example.com').fill(email!);
  await page.getByPlaceholder('Password', { exact: true }).fill(password!);
  await page.getByText('Log in', { exact: true }).click();

  await page.getByRole('tab', { name: 'Courses' }).click();
  // The side rail stays open while the mouse rests on it and covers the page.
  await page.mouse.move(900, 400);
  // The form is folded once the account has a course.
  const codeField = page.getByPlaceholder('CS 488', { exact: true });
  const unfold = page.getByRole('button', { name: /New course/ });
  await expect(codeField.or(unfold).first()).toBeVisible();
  if (!(await codeField.isVisible())) await unfold.click();
  await codeField.fill(code);
  await page.getByPlaceholder('Algorithms', { exact: true }).fill('E2E browser course');
  await page.getByText('Add course', { exact: true }).click();

  await expect(page.getByText(code)).toBeVisible();
});

test('wrong password shows an error and stays on the login screen', async ({ page }) => {
  await page.goto('/');
  await page.getByPlaceholder('you@example.com').fill(email!);
  await page.getByPlaceholder('Password', { exact: true }).fill('definitely-wrong-password');
  await page.getByText('Log in', { exact: true }).click();
  await expect(page.getByText(/invalid login credentials/i)).toBeVisible();
});
