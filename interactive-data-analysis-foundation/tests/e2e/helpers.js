import { expect } from '@playwright/test';
import {
  E2E_PASSWORD,
  E2E_USERS,
  generateE2eRecords,
  summarizeRecords,
} from '../../server/src/seeders/e2eData.js';

export { E2E_PASSWORD, E2E_USERS };

export const records = generateE2eRecords();

export function recordsWhere(filter = {}) {
  return records.filter(
    (record) =>
      (!filter.category || record.category === filter.category) &&
      (!filter.region || record.region === filter.region)
  );
}

export const summary = (filter) => summarizeRecords(recordsWhere(filter));

// Same formatting as the application: en-US with a fixed number of decimals.
export function format(number, digits = 2) {
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export async function login(page, userKey, password = E2E_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(E2E_USERS[userKey].username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

export async function loginAndWait(page, userKey) {
  await login(page, userKey);
  await expect(page.getByRole('heading', { name: 'Datasets' })).toBeVisible();
}

export async function logout(page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

// The table of records (it has sortable column buttons), as opposed to the aggregation table.
export function recordsTable(page) {
  return page.getByRole('table').filter({ has: page.getByRole('button', { name: 'Timestamp' }) });
}

export function aggregationPanel(page) {
  return page.getByRole('region', { name: 'Aggregations' });
}

export async function openExplorer(page) {
  await page.getByRole('link', { name: 'Explore' }).first().click();
  await expect(page.getByRole('heading', { name: /^Dataset \d+$/ })).toBeVisible();
  await expect(recordsTable(page).getByRole('row')).toHaveCount(26); // header + 25 rows
}

export function filterBar(page) {
  return page.locator('.filter-bar');
}

// One of the selects of the aggregation panel (Group by / Metric / View), found by its visible label.
export function panelSelect(panel, label) {
  return panel.locator('label').filter({ hasText: new RegExp(`^${label}`) }).locator('select');
}
