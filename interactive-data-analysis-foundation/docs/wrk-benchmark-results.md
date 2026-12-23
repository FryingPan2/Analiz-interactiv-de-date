# WRK — Browser Worker Computation: benchmark results

## 1. Objective

Show that an expensive client-side computation blocks the user interface when it
runs on the main thread, and that moving it into a Web Worker keeps the interface
responsive while producing exactly the same result.

## 2. Workload

The page `/benchmark` downloads the record values of the seeded dataset
(100,000 rows) as a binary `Float64Array` and runs one analysis on a prefix of
10,000, 50,000 or 100,000 values:

- mean, sample standard deviation, minimum, maximum;
- percentiles p50 / p90 / p95 / p99 (sort + linear interpolation);
- a 20-bin histogram;
- a **bootstrap confidence interval of the mean**: 1,000 resamples with
  replacement, each of the same size as the data (about 10^8 random draws at
  100,000 records). This is the part that makes the computation expensive.

The random generator is seeded (mulberry32), so the result is deterministic. The
same function (`analysisCore.js`) is imported by the main-thread runner and by the
worker, so any difference in the output would be a bug.

The earlier milestone-2 benchmark (count, sum, average, min, max over 100,000
values) took 2–7 ms and could not freeze the page, so it did not demonstrate the
problem the package is about. It is kept in the page under "Original simple
benchmark".

## 3. Test environment

| Item | Value |
|---|---|
| CPU | AMD Ryzen 7 7735HS with Radeon Graphics (3.20 GHz) |
| RAM | 16 GB (15.2 GB usable) |
| Operating system | Windows 11 Home, version 26H2 |
| Browser and version | Firefox 162.0.2 |
| Display refresh rate | not verified; frames of 7.0–7.6 ms suggest about 140 Hz |
| Node.js | v24.13.1 |
| Power mode | plugged in |
| Server | local, same machine (loopback), `npm run dev` |

## 4. Method

- Run from `/benchmark`, button **Run full benchmark**, with the tab visible and
  no interaction with the page during the run.
- Three modes: main thread; worker with the data **copied** (structured clone);
  worker with the buffer **transferred** (zero copy).
- Three repetitions per size and mode. The table shows the **median**.
- One discarded warm-up run before the measured runs.
- Every run starts from a fresh copy of the data. A new worker is created for each
  worker run, so worker startup is part of the total time (cold start).
- **Compute** is measured around the analysis itself (inside the worker for worker
  runs). **Total** is measured from just before the run starts until the result is
  available. **Transfer** is the duration of the `postMessage` call.
- **Max frame gap** is the longest time between two consecutive
  `requestAnimationFrame` callbacks while the run was in progress. A blocked main
  thread produces one gap about as long as the blockage. **Frames > 50 ms** counts
  gaps above 50 ms.
- **Same result** compares the full result object (statistics, percentiles,
  histogram, bootstrap interval) with the main-thread result for the same size.

## 5. Results

| Records | Mode | Compute (ms) | Total (ms) | Transfer (ms) | Max frame gap (ms) | Frames >50 ms | Same result |
|---:|---|---:|---:|---:|---:|---:|:---:|
| 10,000 | Main thread | 78.0 | 78.0 | 0.00 | 76.5 | 1 | yes |
| 10,000 | Worker (copy) | 80.0 | 96.0 | 0.00 | 7.0 | 0 | yes |
| 10,000 | Worker (transfer) | 80.0 | 95.0 | 0.00 | 7.0 | 0 | yes |
| 50,000 | Main thread | 408.0 | 408.0 | 0.00 | 403.4 | 1 | yes |
| 50,000 | Worker (copy) | 418.0 | 432.0 | 0.00 | 7.6 | 0 | yes |
| 50,000 | Worker (transfer) | 424.0 | 445.0 | 0.00 | 7.6 | 0 | yes |
| 100,000 | Main thread | 938.0 | 938.0 | 0.00 | 939.0 | 1 | yes |
| 100,000 | Worker (copy) | 999.0 | 1016.0 | 1.00 | 7.6 | 0 | yes |
| 100,000 | Worker (transfer) | 1007.0 | 1018.0 | 0.00 | 7.6 | 0 | yes |

Firefox does not implement the Long Tasks API, so the "longest long task" column
is not available in this table (it is shown as `n/a` on the page). In Chrome the
same page reports non-zero long tasks for the main-thread runs. The frame-gap
measurement is therefore the primary responsiveness metric.

## 6. Interpretation

- **The main thread is blocked for the whole computation.** The longest frame gap
  (76.5, 403.4 and 939.0 ms) is practically equal to the compute time (78, 408 and
  938 ms). The page cannot repaint or react to input for that long. The live
  indicator on the page freezes and text typed in the test field does not appear.
- **With a worker the interface stays responsive at every size.** The longest gap is
  7.0–7.6 ms, about one frame, and no frame exceeds 50 ms, even though the worker
  computes for about a second.
- **The worker is not faster.** Compute time is 2–7% higher than on the main thread
  (for 100,000 records: 999 and 1,007 ms against 938 ms). Likely reasons, not
  separately measured: a new worker compiles and warms up the code from scratch on
  each run, and a worker thread has no priority over the page. The benefit of the
  package is responsiveness, not throughput.
- **Fixed overhead is small.** Total minus compute for worker runs is 11–21 ms at
  every size, so worker startup plus messaging is roughly constant and does not
  grow with the data.
- **Compute time scales linearly with the number of records.** 78 → 408 → 938 ms for
  10,000 → 50,000 → 100,000 records.
- **Copy and transfer are indistinguishable at this size.** The `postMessage` call
  took 0–1 ms in both cases, which is at or below the timer resolution of the
  browser, and 800 KB is small. The differences between the two rows (for example
  999 against 1,007 ms) are within run-to-run noise. Transferring a buffer would
  matter for much larger arrays; this experiment does not show a benefit.
- **Results are identical in all runs.** Same-result checks passed for every size and
  mode, as expected from the shared, seeded implementation.

## 7. Cancellation and progress

The worker reports progress about every 2% of the bootstrap iterations, shown as a
progress bar. **Cancel** terminates the worker (`worker.terminate()`), which stops
the computation immediately; the page stays responsive throughout. A main-thread
run cannot show progress or be cancelled, because the page is frozen.

## 8. Limitations

- One machine, one browser, three repetitions per row. Medians reduce noise but do
  not give confidence intervals. Absolute times are not comparable with other
  machines; the ratios (frozen time against compute time) are.
- The browser rounds timers (values appear in whole milliseconds), so differences
  of a few milliseconds, such as copy against transfer, cannot be resolved.
- Frame timing depends on the tab being visible and on the display refresh rate.
- The server runs on the same machine, so download time (about 100–200 ms) is
  not representative of a real network. Download time is not included in the
  table.
- Only a CPU-bound numeric workload was tested, with one worker at a time.
- Not tested: other browsers, mobile devices, CPU throttling, several workers in
  parallel.

## 9. How to reproduce

1. `npm install`, `npm run seed --workspace server`, `npm run dev`.
2. Open http://localhost:5173, log in, open **WRK benchmark**.
3. Keep the tab visible, press **Run full benchmark**, wait until it finishes
   (1–2 minutes), press **Copy as Markdown**.
4. Increase *Bootstrap iterations* if the main-thread run is too short to notice
   on a faster computer.

Automated checks: `client/src/features/analysis/*.test.js` verify determinism,
statistics against known values, progress reporting, empty/single-value input,
and the aggregation of benchmark runs.
