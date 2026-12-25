import { describe, expect, it } from 'vitest';
import { generateSampleRecords } from './sampleRecords.js';

describe('generateSampleRecords', () => {
  it('returns the requested number of valid rows', () => {
    const rows = generateSampleRecords(50);

    expect(rows).toHaveLength(50);

    for (const row of rows) {
      expect(Number.isNaN(Date.parse(row.timestamp))).toBe(false);
      expect(row.category.length).toBeGreaterThan(0);
      expect(row.region.length).toBeGreaterThan(0);
      expect(row.value).toBeGreaterThanOrEqual(0);
    }
  });

  it('is deterministic for a seed and differs between seeds', () => {
    expect(generateSampleRecords(20, 7)).toEqual(generateSampleRecords(20, 7));
    expect(generateSampleRecords(20, 7)).not.toEqual(generateSampleRecords(20, 8));
  });
});
