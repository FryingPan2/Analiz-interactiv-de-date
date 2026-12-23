import { describe, expect, it } from 'vitest';
import {
  analyzeValues,
  bootstrapMean,
  createRandom,
  histogram,
  percentileOfSorted,
} from './analysisCore.js';

describe('createRandom', () => {
  it('produces the same sequence for the same seed', () => {
    const first = createRandom(42);
    const second = createRandom(42);

    for (let index = 0; index < 5; index += 1) {
      expect(first()).toBe(second());
    }
  });

  it('produces numbers in [0, 1)', () => {
    const random = createRandom(7);

    for (let index = 0; index < 1000; index += 1) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('percentileOfSorted', () => {
  it('interpolates between neighbouring values', () => {
    const sorted = Float64Array.from([10, 20, 30, 40]);

    expect(percentileOfSorted(sorted, 0)).toBe(10);
    expect(percentileOfSorted(sorted, 0.5)).toBe(25);
    expect(percentileOfSorted(sorted, 1)).toBe(40);
  });

  it('returns null for an empty array', () => {
    expect(percentileOfSorted(new Float64Array(0), 0.5)).toBeNull();
  });
});

describe('histogram', () => {
  it('counts every value exactly once', () => {
    const values = Float64Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const result = histogram(values, 0, 10, 5);

    expect(result.counts.reduce((a, b) => a + b, 0)).toBe(values.length);
    expect(result.counts[4]).toBe(3); // 8, 9 and the maximum (10)
  });

  it('puts identical values in the first bin', () => {
    const result = histogram(Float64Array.from([5, 5, 5]), 5, 5, 4);

    expect(result.counts).toEqual([3, 0, 0, 0]);
  });
});

describe('analyzeValues', () => {
  const values = Float64Array.from([2, 4, 4, 4, 5, 5, 7, 9]);

  it('computes the basic statistics', () => {
    const result = analyzeValues(values, { bootstrapIterations: 10 });

    expect(result.recordCount).toBe(8);
    expect(result.mean).toBe(5);
    expect(result.minimum).toBe(2);
    expect(result.maximum).toBe(9);
    // Sample standard deviation of this classic data set.
    expect(result.standardDeviation).toBeCloseTo(Math.sqrt(32 / 7), 10);
    expect(result.percentiles.p50).toBe(4.5);
  });

  it('does not modify the input array', () => {
    const copy = Float64Array.from(values);
    analyzeValues(values, { bootstrapIterations: 5 });

    expect(Array.from(values)).toEqual(Array.from(copy));
  });

  it('returns identical results for identical input and seed', () => {
    const first = analyzeValues(values, { bootstrapIterations: 200 });
    const second = analyzeValues(Float64Array.from(values), {
      bootstrapIterations: 200,
    });

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('changes the bootstrap result when the seed changes', () => {
    const first = analyzeValues(values, { bootstrapIterations: 200, seed: 1 });
    const second = analyzeValues(values, { bootstrapIterations: 200, seed: 2 });

    expect(first.bootstrap.ci95Low).not.toBe(second.bootstrap.ci95Low);
    expect(first.mean).toBe(second.mean);
  });

  it('handles an empty data set', () => {
    const result = analyzeValues(new Float64Array(0));

    expect(result.recordCount).toBe(0);
    expect(result.mean).toBeNull();
  });

  it('handles a single value', () => {
    const result = analyzeValues(Float64Array.from([3]), { bootstrapIterations: 5 });

    expect(result.mean).toBe(3);
    expect(result.standardDeviation).toBe(0);
    expect(result.bootstrap.ci95Low).toBe(3);
    expect(result.bootstrap.ci95High).toBe(3);
  });
});

describe('bootstrapMean', () => {
  it('reports progress up to 100%', () => {
    const reports = [];

    bootstrapMean(Float64Array.from([1, 2, 3]), 100, 1, (fraction) =>
      reports.push(fraction)
    );

    expect(reports.length).toBeGreaterThan(1);
    expect(reports.at(-1)).toBe(1);
    expect([...reports].sort((a, b) => a - b)).toEqual(reports);
  });

  it('gives a confidence interval around the sample mean', () => {
    const data = Float64Array.from({ length: 500 }, (_, index) => index % 50);
    const mean = data.reduce((sum, value) => sum + value, 0) / data.length;
    const result = bootstrapMean(data, 300, 3);

    expect(result.ci95Low).toBeLessThan(mean);
    expect(result.ci95High).toBeGreaterThan(mean);
  });
});
