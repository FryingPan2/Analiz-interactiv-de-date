import { describe, expect, it } from 'vitest';
import { formatDateTime, formatNumber, pageRange } from './format.js';

describe('formatNumber', () => {
  it('formats numbers with thousands separators', () => {
    expect(formatNumber(1234.5)).toBe('1,234.50');
    expect(formatNumber('100000', 0)).toBe('100,000');
  });

  it('returns a dash for invalid values', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber('abc')).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('returns a dash for invalid dates', () => {
    expect(formatDateTime('not a date')).toBe('—');
  });
});

describe('pageRange', () => {
  it('computes the first and last record on a page', () => {
    expect(pageRange(1, 25, 100)).toEqual({ from: 1, to: 25 });
    expect(pageRange(4, 25, 100)).toEqual({ from: 76, to: 100 });
    expect(pageRange(3, 50, 120)).toEqual({ from: 101, to: 120 });
  });

  it('handles an empty result', () => {
    expect(pageRange(1, 25, 0)).toEqual({ from: 0, to: 0 });
  });
});
