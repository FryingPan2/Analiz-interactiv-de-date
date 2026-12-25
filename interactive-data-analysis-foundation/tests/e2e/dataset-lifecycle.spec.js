import { test, expect } from '@playwright/test';
import { loginAndWait, logout } from './helpers.js';

function card(page, name) {
  return page.locator('article.card').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

test.describe('Dataset lifecycle (administrator)', () => {
  test('an administrator creates, loads, processes and deletes a dataset; the rules are enforced', async ({ page }) => {
    const name = `E2E lifecycle ${Date.now()}`;
    page.on('dialog', (dialog) => dialog.accept());

    await loginAndWait(page, 'admin');

    // Create: the new dataset is pending and empty.
    await page.getByLabel('Dataset name').fill(name);
    await page.getByRole('button', { name: 'Create dataset' }).click();

    const mine = card(page, name);
    await expect(mine).toBeVisible();
    await expect(mine.getByText('pending', { exact: true })).toBeVisible();

    // Rule: an empty dataset cannot be processed.
    await mine.getByRole('button', { name: 'Start processing' }).click();
    await expect(mine.getByRole('alert')).toContainText('without records');
    await expect(mine.getByText('pending', { exact: true })).toBeVisible();

    // Load records, then process.
    await mine.getByRole('button', { name: /Add 1000 sample records/ }).click();
    await expect(mine.getByText('1,000', { exact: true })).toBeVisible();

    await mine.getByRole('button', { name: 'Start processing' }).click();
    await expect(mine.getByText('processing', { exact: true })).toBeVisible();

    // Rules: no more records and no delete while processing.
    await expect(mine.getByRole('button', { name: /sample records/ })).toHaveCount(0);
    await mine.getByRole('button', { name: 'Delete' }).click();
    await expect(mine.getByRole('alert')).toContainText('being processed');
    await expect(mine).toBeVisible();

    await mine.getByRole('button', { name: 'Mark ready' }).click();
    await expect(mine.getByText('ready', { exact: true })).toBeVisible();
    await expect(mine.getByRole('button', { name: 'Mark ready' })).toHaveCount(0);

    // The ready dataset can be explored.
    await mine.getByRole('link', { name: 'Explore' }).click();
    await expect(page.getByRole('heading', { name: /^Dataset \d+$/ })).toBeVisible();
    await page.getByRole('link', { name: 'Datasets' }).first().click();

    // An analyst sees it, but gets no controls and the server refuses the calls.
    await logout(page);
    await loginAndWait(page, 'analyst');
    await expect(card(page, name)).toBeVisible();
    await expect(card(page, name).getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create dataset' })).toHaveCount(0);

    const created = await page.request.post('/api/datasets', { data: { name: 'Analyst attempt' } });
    expect(created.status()).toBe(403);
    await logout(page);

    // Delete as administrator.
    await loginAndWait(page, 'admin');
    await card(page, name).getByRole('button', { name: 'Delete' }).click();
    await expect(card(page, name)).toHaveCount(0);
  });
});
