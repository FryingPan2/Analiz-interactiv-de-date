// Measures how responsive the page stayed while a calculation was running.
//
// A requestAnimationFrame loop records the gap between consecutive frames.
// If the main thread is blocked, frames stop and one huge gap appears.
// (Browsers pause animation frames in background tabs, so keep the tab visible.)

export function percentile(sortedValues, fraction) {
  if (sortedValues.length === 0) return 0;
  const index = Math.min(
    sortedValues.length - 1,
    Math.floor(sortedValues.length * fraction)
  );
  return sortedValues[index];
}

// Pure summary of frame gaps (milliseconds) - unit tested.
export function summarizeFrameGaps(gaps) {
  if (gaps.length === 0) {
    return { frames: 0, maxGapMs: 0, p95GapMs: 0, framesOver50ms: 0, averageFps: 0 };
  }

  const sorted = [...gaps].sort((a, b) => a - b);
  const totalMs = gaps.reduce((sum, gap) => sum + gap, 0);

  return {
    frames: gaps.length,
    maxGapMs: sorted[sorted.length - 1],
    p95GapMs: percentile(sorted, 0.95),
    framesOver50ms: gaps.filter((gap) => gap > 50).length,
    averageFps: totalMs > 0 ? (gaps.length / totalMs) * 1000 : 0,
  };
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export function createResponsivenessMonitor() {
  let frameId = null;
  let lastTimestamp = null;
  let gaps = [];
  let observer = null;
  let longTasks = [];

  function tick(timestamp) {
    if (lastTimestamp !== null) {
      gaps.push(timestamp - lastTimestamp);
    }
    lastTimestamp = timestamp;
    frameId = requestAnimationFrame(tick);
  }

  return {
    // Resolves once a few baseline frames were recorded.
    async start() {
      gaps = [];
      longTasks = [];
      lastTimestamp = null;

      try {
        // Some browsers (e.g. Firefox) accept the call but never report
        // anything, so check support explicitly and report "n/a" instead.
        if (!PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
          throw new Error('Long Tasks API not supported');
        }

        observer = new PerformanceObserver((list) => {
          longTasks.push(...list.getEntries());
        });
        observer.observe({ entryTypes: ['longtask'] });
      } catch {
        observer = null; // Long Tasks API not supported (e.g. Firefox).
      }

      frameId = requestAnimationFrame(tick);
      await nextFrame();
      await nextFrame();
      await nextFrame();
      gaps = []; // Drop the warm-up frames.
    },

    // Waits for the first frames after the work so a blocked period is recorded.
    async stop() {
      await nextFrame();
      await nextFrame();
      cancelAnimationFrame(frameId);

      // Entries are delivered asynchronously: collect the pending ones
      // before disconnecting, otherwise short runs report no long task.
      if (observer) {
        longTasks.push(...observer.takeRecords());
        observer.disconnect();
      }

      const summary = summarizeFrameGaps(gaps);

      return {
        ...summary,
        longTasks: observer
          ? {
              count: longTasks.length,
              maxMs: longTasks.reduce((max, task) => Math.max(max, task.duration), 0),
              totalMs: longTasks.reduce((sum, task) => sum + task.duration, 0),
            }
          : null,
      };
    },
  };
}
