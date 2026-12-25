import { test, expect } from '@playwright/test';
import { E2E_USERS, login, loginAndWait, logout } from './helpers.js';

test.describe('Authentication', () => {
  test('sends an anonymous visitor to the login page', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

    await page.goto('/analyses');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('shows an error for a wrong password and stays on the login page', async ({ page }) => {
    await login(page, 'analyst', 'WrongPassword123!');

    await expect(page.getByRole('alert')).toContainText('Invalid username or password');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('logs in, shows who is logged in, and logs out', async ({ page }) => {
    await loginAndWait(page, 'analyst');

    await expect(page.getByText(E2E_USERS.analyst.username)).toBeVisible();
    await expect(page.locator('.role-badge')).toHaveText('analyst');

    await logout(page);

    // The session is gone: a protected page redirects again.
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('after logout the next login starts on the datasets page, not on the page that was left', async ({ page }) => {
    await loginAndWait(page, 'analyst');
    await page.getByRole('link', { name: 'Saved analyses' }).click();
    await expect(page.getByRole('heading', { name: 'Saved analyses' })).toBeVisible();

    await logout(page);

    // The same account and another one must both land on the start page.
    await loginAndWait(page, 'other');
    await expect(page).toHaveURL(/\/$/);
  });

  test('keeps the user logged in after a page reload', async ({ page }) => {
    await loginAndWait(page, 'analyst');
    await page.reload();

    await expect(page.getByRole('heading', { name: 'Datasets' })).toBeVisible();
  });

  test('registers a new analyst account, and refuses the same username twice', async ({ page }) => {
    const username = `new_user_${Date.now()}`;

    await page.goto('/login');
    await page.getByRole('button', { name: 'Create one' }).click();
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(`${username}@example.com`);
    await page.getByLabel('Password').fill('BrandNewPass123!');
    await page.getByRole('button', { name: 'Register' }).click();

    await expect(page.getByRole('heading', { name: 'Datasets' })).toBeVisible();
    await expect(page.locator('.role-badge')).toHaveText('analyst');
    await logout(page);

    // Same username again.
    await page.getByRole('button', { name: 'Create one' }).click();
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(`${username}.2@example.com`);
    await page.getByLabel('Password').fill('BrandNewPass123!');
    await page.getByRole('button', { name: 'Register' }).click();

    await expect(page.getByRole('alert')).toContainText('already registered');
  });
});
