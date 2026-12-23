# WRK — Browser Worker Computation

## Requirement

*Expensive client-side processing without blocking interaction.*
Required verification: UI responsiveness and computation timings before/after the
worker, a correct result, progress/cancellation where relevant.

## Expensive operation

Statistics, percentiles, a histogram and a seeded bootstrap confidence interval of
the mean over up to 100,000 record values (see
[`wrk-benchmark-results.md`](../wrk-benchmark-results.md), section 2). With 1,000
resamples it takes about 0.9 s at 100,000 records, enough to freeze the page.

## Implementation

| Part | File |
|---|---|
| Shared analysis code (runs in both places) | `client/src/features/analysis/analysisCore.js` |
| Web Worker | `client/src/workers/analysisWorker.js` |
| Main-thread and worker runners, cancellation | `client/src/features/analysis/runners.js` |
| Responsiveness measurement (frame gaps, long tasks) | `client/src/features/analysis/responsiveness.js` |
| Benchmark aggregation and Markdown export | `client/src/features/analysis/benchmarkReport.js` |
| User interface | `client/src/features/analysis/WrkLab.jsx`, `LiveIndicator.jsx` |
| Binary download of values (800 KB for 100,000 records) | `GET /api/datasets/:id/values` |

## Correctness

Both modes call the same pure function with a seeded random generator, so results
must be identical. The benchmark compares the complete result object of every run
with the main-thread result and shows `yes` / `NO` / `n/a`. Unit tests cover
determinism, known statistics, empty and single-value input, and progress.

## Evidence

Measured results, method and interpretation:
[`wrk-benchmark-results.md`](../wrk-benchmark-results.md). Summary at 100,000
records: main thread frozen for 939 ms; with a worker the longest frame gap is
7.6 ms and no frame exceeds 50 ms; compute time is 2–7% higher in the worker.

## Optional extension covered

Cancellation (`worker.terminate()`) and typed-array transfer (the benchmark
compares copying with zero-copy transfer; no difference is measurable at 800 KB).

## Limitations

See section 8 of the results document.

ADR: [`ADR-001`](../adr/ADR-001-wrk-web-worker.md).
