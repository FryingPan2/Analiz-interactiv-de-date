import { describe, expect, it } from 'vitest';
import { formatCompact, summarize, toChartData } from './aggregations.js';

const rows = [
  { label: 'Food', recordCount: 2, totalValue: 300, averageValue: 150, minimumValue: 100, maximumValue: 200 },
  { label: 'Sports', recordCount: '3', totalValue: '600', averageValue: '200', minimumValue: '50', maximumValue: '400' },
];

describe('summarize', () => {
  it('combines grouped rows into overall figures', () => {
    expect(summarize(rows)).toEqual({
      recordCount: 5,
      total: 900,
      average: 180,
      minimum: 50,
      maximum: 400,
    });
  });

  it('handles an empty result', () => {
    expect(summarize([])).toEqual({
      recordCount: 0,
      total: 0,
      average: null,
      minimum: null,
      maximum: null,
    });
  });
});

describe('toChartData', () => {
  it('maps the selected metric to numeric chart points', () => {
    expect(toChartData(rows, 'totalValue')).toEqual([
      { label: 'Food', value: 300 },
      { label: 'Sports', value: 600 },
    ]);
  });

  it('falls back to the record count for an unknown metric', () => {
    expect(toChartData(rows, 'nope')[1].value).toBe(3);
  });
});

describe('formatCompact', () => {
  it('shortens large numbers', () => {
    expect(formatCompact(12500)).toBe('12.5K');
    expect(formatCompact(950)).toBe('950');
  });
});
