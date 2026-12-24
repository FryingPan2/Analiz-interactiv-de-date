import { test, expect } from '@playwright/test';
import { E2E_USERS, loginAndWait, logout, openExplorer } from './helpers.js';

async function saveAnalysisAs(page, userKey, name) {
  await loginAndWait(page, userKey);
  await openExplorer(page);
  await page.getByPlaceholder('e.g. Food sales by month').fill(name);
  await page.getByRole('button', { name: 'Save analysis' }).click();
  await expect(page.getByRole('status')).toContainText('Analysis saved.');
}

test.describe('Permissions between users', () => {
  test('an analyst never sees or reaches another analyst’s analyses; an administrator does', async ({ page }) => {
    const name = `E2E private analysis ${Date.now()}`;

    // 1. Another analyst saves a private analysis.
    await saveAnalysisAs(page, 'other', name);
    await logout(page);

    // 2. The analyst does not see it, and has no "all users" option.
    await loginAndWait(page, 'analyst');
    await page.getByRole('link', { name: 'Saved analyses' }).click();
    await expect(page.getByRole('heading', { name: 'Saved analyses' })).toBeVisible();
    await expect(page.getByRole('row', { name })).toHaveCount(0);
    await expect(page.getByLabel(/all users/i)).toHaveCount(0);

    // The server refuses too, not only the interface.
    const allScope = await page.request.get('/api/analyses?scope=all');
    expect(allScope.status()).toBe(403);
    const adminArea = await page.request.get('/api/admin/check');
    expect(adminArea.status()).toBe(403);
    await logout(page);

    // 3. The administrator can list everyone's analyses and delete them.
    await loginAndWait(page, 'admin');
    await expect(page.locator('.role-badge')).toHaveText('admin');
    await page.getByRole('link', { name: 'Saved analyses' }).click();
    await page.getByLabel(/all users/i).check();

    const row = page.getByRole('row', { name: new RegExp(name) });
    await expect(row).toContainText(E2E_USERS.other.username);

    expect((await page.request.get('/api/admin/check')).status()).toBe(200);

    page.once('dialog', (dialog) => dialog.accept());
    await row.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });

  test('a protected API call without a session is refused', async ({ request }) => {
    const response = await request.get('/api/datasets');

    expect(response.status()).toBe(401);
  });
});
