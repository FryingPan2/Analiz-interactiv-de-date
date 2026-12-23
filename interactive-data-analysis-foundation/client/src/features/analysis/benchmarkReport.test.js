import { describe, expect, it } from 'vitest';
import {
  aggregateRuns,
  median,
  resultsEqual,
  toMarkdownTable,
} from './benchmarkReport.js';

function run(mode, computeMs, maxGapMs, identicalToMain = true) {
  return {
    size: 10000,
    mode,
    computeMs,
    totalMs: computeMs + 5,
    transferMs: 1,
    identicalToMain,
    responsiveness: { maxGapMs, framesOver50ms: 0, longTasks: null },
  };
}

describe('median', () => {
  it('handles odd and even counts', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('resultsEqual', () => {
  it('compares results by value', () => {
    expect(resultsEqual({ a: 1, b: [1, 2] }, { a: 1, b: [1, 2] })).toBe(true);
    expect(resultsEqual({ a: 1 }, { a: 1.0000001 })).toBe(false);
  });
});

describe('aggregateRuns', () => {
  it('uses the median of repeated runs per size and mode', () => {
    const rows = aggregateRuns([
      run('main', 100, 100),
      run('main', 300, 300),
      run('main', 200, 200),
      run('worker-copy', 120, 20),
    ]);

    const main = rows.find((row) => row.mode === 'main');

    expect(rows).toHaveLength(2);
    expect(main.runs).toBe(3);
    expect(main.computeMs).toBe(200);
    expect(main.maxGapMs).toBe(200);
  });

  it('reports n/a when there is no main-thread reference', () => {
    const rows = aggregateRuns([run('worker-transfer', 100, 20, null)]);

    expect(rows[0].identical).toBeNull();
    expect(toMarkdownTable(rows)).toContain('n/a');
  });

  it('flags a run whose result differs from the main thread', () => {
    const rows = aggregateRuns([run('worker-copy', 100, 20, false)]);

    expect(rows[0].identical).toBe(false);
  });
});

describe('toMarkdownTable', () => {
  it('produces a header, a separator and one line per row', () => {
    const table = toMarkdownTable(aggregateRuns([run('main', 100, 100)]));
    const lines = table.split('\n');

    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('Main thread');
    expect(lines[2]).toContain('10,000');
    expect(lines[2]).toContain('yes');
  });
});
