// Small, fully deterministic data for the end-to-end tests.
// This module has no database imports, so the Playwright tests can use it to
// compute the numbers they expect on screen.

export const E2E_PASSWORD = 'E2ePassword123!';

export const E2E_USERS = {
  admin: { username: 'e2e_admin', email: 'e2e_admin@example.com', role: 'admin' },
  analyst: { username: 'e2e_analyst', email: 'e2e_analyst@example.com', role: 'analyst' },
  other: { username: 'e2e_other', email: 'e2e_other@example.com', role: 'analyst' },
};

export const E2E_CATEGORIES = ['Electronics', 'Furniture', 'Clothing', 'Food', 'Sports'];
export const E2E_REGIONS = ['North', 'South', 'East', 'West', 'Central'];
export const E2E_RECORD_COUNT = 237;
export const E2E_DATASET_NAME = 'E2E Sales Dataset';

// Record i has category i mod 5, region floor(i / 5) mod 5, an integer value from 1 to 100
// and a timestamp one day after the previous record, starting on 1 January 2026.
export function generateE2eRecords() {
  return Array.from({ length: E2E_RECORD_COUNT }, (_, index) => ({
    timestamp: new Date(Date.UTC(2026, 0, 1 + index, 12, 0, 0)),
    category: E2E_CATEGORIES[index % 5],
    region: E2E_REGIONS[Math.floor(index / 5) % 5],
    value: ((index * 37) % 100) + 1,
  }));
}

// Count, total, average, minimum and maximum of the values, as the aggregation table shows them.
export function summarizeRecords(records) {
  const values = records.map((record) => record.value);
  const total = values.reduce((sum, value) => sum + value, 0);

  return {
    recordCount: records.length,
    total,
    average: total / values.length,
    minimum: Math.min(...values),
    maximum: Math.max(...values),
  };
}
