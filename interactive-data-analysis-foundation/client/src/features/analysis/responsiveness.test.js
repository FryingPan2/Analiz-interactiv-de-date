import { describe, expect, it } from 'vitest';
import { summarizeFrameGaps } from './responsiveness.js';

describe('summarizeFrameGaps', () => {
  it('describes a smooth run', () => {
    const summary = summarizeFrameGaps(Array(60).fill(16.67));

    expect(summary.frames).toBe(60);
    expect(summary.maxGapMs).toBeCloseTo(16.67);
    expect(summary.framesOver50ms).toBe(0);
    expect(summary.averageFps).toBeCloseTo(60, 0);
  });

  it('reveals a blocked main thread as one very large gap', () => {
    const summary = summarizeFrameGaps([16, 17, 16, 950, 16, 17]);

    expect(summary.maxGapMs).toBe(950);
    expect(summary.framesOver50ms).toBe(1);
  });

  it('handles no frames', () => {
    expect(summarizeFrameGaps([]).frames).toBe(0);
  });
});
