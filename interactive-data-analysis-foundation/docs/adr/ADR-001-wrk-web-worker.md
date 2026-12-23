# ADR-001: Move the heavy analysis into a Web Worker (WRK)

**Status:** Accepted

## Problem

The analysis page computes statistics and a bootstrap confidence interval over up
to 100,000 values. On the main thread this takes about one second, during which the
page cannot repaint or react to input.

## Alternatives

| Option | Assessment |
|---|---|
| Keep it on the main thread | Simplest. Measured: the page is frozen for as long as the computation runs (939 ms at 100,000 records). |
| Split the work into chunks with `setTimeout` / `requestIdleCallback` | No worker code, but the logic must be restructured and the total time grows; long chunks still cause jank. |
| Compute on the server | Frees the browser, but is not browser-side computation, loads the shared server, and the data would have to stay on the server for every parameter change. |
| **Dedicated Web Worker** | Runs in parallel with the UI thread; the page stays responsive; needs messaging and data transfer. |
| Worker pool | Could shorten the total time by splitting the resamples, but adds complexity that the requirement does not need. |

## Decision

Use one dedicated module Web Worker per run. The analysis lives in a pure module
(`analysisCore.js`) imported by both the worker and the main-thread runner, so the
two modes cannot diverge. A seeded random generator makes the output deterministic.
Data is downloaded as a binary `Float64Array` and passed to the worker by copy or
by transfer. Cancellation terminates the worker.

## Experiment and tests

Full benchmark on 10,000 / 50,000 / 100,000 records, three modes, three repetitions
(see `docs/wrk-benchmark-results.md`):

- longest frame gap on the main thread: 76.5 / 403.4 / 939.0 ms; with a worker:
  7.0–7.6 ms at every size;
- worker compute time is 2–7% higher than on the main thread; fixed overhead of
  11–21 ms per run;
- copy and transfer are not distinguishable at 800 KB;
- results identical in all runs.

Unit tests check the analysis (known values, determinism, progress, edge cases),
the frame-gap summary and the benchmark aggregation.

## Consequences and limitations

- Additional code: worker, message protocol, runners, measurement tools.
- The worker does not speed up the computation; it only keeps the page responsive.
- A new worker per run adds about 10–20 ms and a cold start; a long-lived worker
  would avoid that but was not tried.
- Cancelling discards all progress, because `terminate()` cannot be resumed.
- Measurements come from one machine and browser, with millisecond timer
  resolution; see section 8 of the results document.
