import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import {
  aggregationPanel,
  filterBar,
  panelSelect,
  format,
  loginAndWait,
  openExplorer,
  records,
  recordsTable,
  recordsWhere,
  summary,
} from './helpers.js';

test.describe('Analyst workflow', () => {
  test.beforeEach(async ({ page }) => {
    await loginAndWait(page, 'analyst');
  });

  test('lists the dataset with its record count', async ({ page }) => {
    const card = page.locator('article.card', { hasText: 'E2E Sales Dataset' });

    await expect(card).toBeVisible();
    await expect(card).toContainText(String(records.length));
  });

  test('pages through the records on the server', async ({ page }) => {
    await openExplorer(page);

    await expect(page.getByText(`1–25 of ${records.length}`)).toBeVisible();
    await page.getByRole('button', { name: 'Next ›' }).click();
    await expect(page.getByText(`26–50 of ${records.length}`)).toBeVisible();
    await expect(page.getByText('Page 2 of 10')).toBeVisible();

    await page.getByRole('button', { name: 'Last »' }).click();
    await expect(page.getByText(`226–${records.length} of ${records.length}`)).toBeVisible();
    // 237 records: the last page holds 12 rows.
    await expect(recordsTable(page).getByRole('row')).toHaveCount(13);
  });

  test('sorts by a column and filters by category and region', async ({ page }) => {
    await openExplorer(page);

    await page.getByRole('button', { name: 'Value' }).click();
    await expect(page.getByRole('columnheader', { name: /Value/ })).toHaveAttribute('aria-sort', 'ascending');
    const minimum = Math.min(...records.map((record) => record.value));
    await expect(recordsTable(page).getByRole('row').nth(1).getByRole('cell').nth(4)).toHaveText(format(minimum));

    await filterBar(page).getByLabel('Category').selectOption('Food');
    const food = recordsWhere({ category: 'Food' });
    await expect(page.getByText(`1–25 of ${food.length}`)).toBeVisible();

    await filterBar(page).getByLabel('Region').selectOption('North');
    const foodNorth = recordsWhere({ category: 'Food', region: 'North' });
    await expect(page.getByText(`1–${foodNorth.length} of ${foodNorth.length}`)).toBeVisible();

    // Every row on screen matches both filters.
    const cells = recordsTable(page).getByRole('row').filter({ hasNot: page.getByRole('columnheader') });
    await expect(cells).toHaveCount(foodNorth.length);
    for (const text of await cells.allInnerTexts()) {
      expect(text).toContain('Food');
      expect(text).toContain('North');
    }

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText(`1–25 of ${records.length}`)).toBeVisible();
  });

  test('shows aggregations that match the data', async ({ page }) => {
    await openExplorer(page);
    const panel = aggregationPanel(page);
    const all = summary();

    // Summary tiles.
    await expect(panel.locator('.stat-tile', { hasText: 'Records' })).toContainText(String(all.recordCount));
    await expect(panel.locator('.stat-tile', { hasText: 'Total value' })).toContainText(format(all.total));
    await expect(panel.locator('.stat-tile', { hasText: 'Average' })).toContainText(format(all.average));

    // The default view is a chart; the exact numbers are in the table view.
    await expect(panel.getByRole('img', { name: /Total value by category/ })).toBeVisible();
    await expect(panel.locator('.recharts-bar-rectangle')).toHaveCount(5); // one bar per category
    await panelSelect(panel, 'View').selectOption('table');

    const food = summary({ category: 'Food' });
    const foodRow = panel.getByRole('row', { name: /^Food / });
    await expect(foodRow).toContainText(String(food.recordCount));
    await expect(foodRow).toContainText(format(food.total));
    await expect(foodRow).toContainText(format(food.average));

    // Group by region instead.
    await panelSelect(panel, 'Group by').selectOption('region');
    await expect(panel.getByRole('columnheader', { name: 'Region' })).toBeVisible();
    const north = summary({ region: 'North' });
    await expect(panel.getByRole('row', { name: /^North / })).toContainText(format(north.total));

    // The filters apply to the aggregations too.
    await filterBar(page).getByLabel('Category').selectOption('Food');
    await expect(panel.locator('.stat-tile', { hasText: 'Records' })).toContainText(String(food.recordCount));
  });

  test('saves an analysis, reopens it and deletes it', async ({ page }) => {
    const name = `E2E Food by region ${Date.now()}`;

    await openExplorer(page);
    await filterBar(page).getByLabel('Category').selectOption('Food');
    await panelSelect(aggregationPanel(page), 'Group by').selectOption('region');
    await panelSelect(aggregationPanel(page), 'View').selectOption('table');

    await page.getByPlaceholder('e.g. Food sales by month').fill(name);
    await page.getByRole('button', { name: 'Save analysis' }).click();
    await expect(page.getByRole('status')).toContainText('Analysis saved.');

    // The same name cannot be saved twice by the same user (enforced by the database).
    await page.getByPlaceholder('e.g. Food sales by month').fill(name);
    await page.getByRole('button', { name: 'Save analysis' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /already/i })).toBeVisible();

    await page.getByRole('link', { name: 'Saved analyses' }).first().click();
    const row = page.getByRole('row', { name: new RegExp(name) });
    await expect(row).toContainText('E2E Sales Dataset');

    // Opening restores the whole configuration.
    await row.getByRole('link', { name: 'Open' }).click();
    await expect(filterBar(page).getByLabel('Category')).toHaveValue('Food');
    await expect(panelSelect(aggregationPanel(page), 'Group by')).toHaveValue('region');
    await expect(panelSelect(aggregationPanel(page), 'View')).toHaveValue('table');

    // Delete (after confirming the dialog).
    await page.getByRole('link', { name: 'Saved analyses' }).first().click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('row', { name: new RegExp(name) }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0);
  });

  test('exports the filtered records as a CSV file', async ({ page }) => {
    await openExplorer(page);
    await filterBar(page).getByLabel('Category').selectOption('Food');
    await expect(page.getByText(/1–25 of \d+/)).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export records (CSV)' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/\.csv$/);

    const content = fs.readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '');
    const lines = content.trim().split(/\r?\n/);
    const food = recordsWhere({ category: 'Food' });

    expect(lines[0].toLowerCase()).toContain('category');
    expect(lines).toHaveLength(food.length + 1);
    expect(lines.slice(1).every((line) => line.includes('Food'))).toBe(true);
  });
});
