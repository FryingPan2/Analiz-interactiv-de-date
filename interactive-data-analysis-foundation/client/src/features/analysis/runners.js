import { analyzeValues } from './analysisCore.js';

function abortError() {
  return new DOMException('The calculation was cancelled.', 'AbortError');
}

// Run on the main thread. The page is frozen until this function returns.
export function runOnMainThread(values, options) {
  const startedAt = performance.now();
  const result = analyzeValues(values, options);

  return {
    result,
    computeMs: performance.now() - startedAt,
    transferMs: 0,
    workerStartMs: 0,
  };
}

// Run in a fresh Web Worker (cold start: startup cost is part of the run).
//
// transfer = true  -> the buffer is moved to the worker (zero copy)
// transfer = false -> the buffer is copied with the structured clone algorithm
//
// Cancelling terminates the worker, which stops it immediately.
export function runInWorker(values, options, { transfer, onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    const id = 1;
    const workerStartedAt = performance.now();

    const worker = new Worker(
      new URL('../../workers/analysisWorker.js', import.meta.url),
      { type: 'module' }
    );

    const workerStartMs = performance.now() - workerStartedAt;
    let transferMs = 0;

    function finish(callback, value) {
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      callback(value);
    }

    function onAbort() {
      finish(reject, abortError());
    }

    signal?.addEventListener('abort', onAbort);

    worker.onmessage = (event) => {
      const message = event.data;

      if (message.type === 'progress') {
        onProgress?.(message.fraction);
      } else if (message.type === 'result') {
        finish(resolve, {
          result: message.result,
          computeMs: message.computeMs,
          transferMs,
          workerStartMs,
        });
      } else if (message.type === 'error') {
        finish(reject, new Error(message.message));
      }
    };

    worker.onerror = (event) => {
      finish(reject, new Error(event.message || 'The worker failed.'));
    };

    // Time spent handing the data to the worker (the call itself).
    const transferStartedAt = performance.now();

    worker.postMessage(
      { type: 'run', id, values, options },
      transfer ? [values.buffer] : []
    );

    transferMs = performance.now() - transferStartedAt;
  });
}
