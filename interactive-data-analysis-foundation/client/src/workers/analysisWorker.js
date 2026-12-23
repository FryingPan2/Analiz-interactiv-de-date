// Runs the heavy analysis away from the main (UI) thread.
//
// Messages from the page:  { type: 'run', id, values, options }
// Messages to the page:    { type: 'progress', id, fraction }
//                          { type: 'result',   id, result, computeMs }
//                          { type: 'error',    id, message }

import { analyzeValues } from '../features/analysis/analysisCore.js';

self.onmessage = (event) => {
  const { type, id, values, options } = event.data;

  if (type !== 'run') return;

  try {
    const startedAt = performance.now();
    let lastReport = 0;

    const result = analyzeValues(values, options, (fraction) => {
      // Do not flood the page with messages.
      if (fraction - lastReport >= 0.02 || fraction === 1) {
        lastReport = fraction;
        self.postMessage({ type: 'progress', id, fraction });
      }
    });

    self.postMessage({
      type: 'result',
      id,
      result,
      computeMs: performance.now() - startedAt,
    });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: error.message });
  }
};
