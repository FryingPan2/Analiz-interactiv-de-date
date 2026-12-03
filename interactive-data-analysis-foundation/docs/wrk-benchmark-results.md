# WRK — Browser Worker Computation Benchmark

## 1. Objective

Compare the performance and responsiveness of calculating statistics on the browser's main JavaScript thread versus using a Web Worker.

The benchmark uses 100,000 records from the seeded dataset.

## 2. Test environment

- Application: Interactive Data Analysis Platform
- Frontend: React and Vite
- Backend: Node.js and Express
- Database: SQLite
- Dataset: Generated Test Dataset
- Number of records: 100,000
- Computation: Count, sum, average, minimum and maximum

## 3. Implementation

### Main-thread computation

The `analyzeRecords.js` module performs the calculation directly on the browser's main thread.

### Web Worker computation

The `dataWorker.js` module performs the same calculation in a separate background thread. The frontend sends the records to the Worker using `postMessage()` and receives the results through its message handler.

### Data retrieval

The endpoint `GET /api/datasets/1/worker-data` supplies the 100,000 records required for the benchmark.

This endpoint is dedicated to the WRK experiment. Normal dataset browsing remains paginated to avoid loading the entire dataset unnecessarily.

## 4. Benchmark results

| Measurement | Main thread | Web Worker |
|---|---:|---:|
| Records processed | 100,000 | 100,000 |
| Calculation time | 2.200 ms | 7.100 ms |
| Total request time | Not measured | 87.500 ms |
| Total | 500,097,444.87 | 500,097,444.87 |
| Average | 5,000.97 | 5,000.97 |
| Minimum | 1.06 | 1.06 |
| Maximum | 9,999.98 | 9,999.98 |

**Result equivalence: Yes**

Both implementations produced identical statistical results.

## 5. Responsiveness measurement

A timer was scheduled immediately before the synchronous main-thread calculation. Its observed delay was 12.100 ms.

This provides an indicator of delayed main-thread work. It may also include browser scheduling overhead and should not be interpreted as a pure measure of computation time.

The Web Worker performs its calculation outside the main thread, allowing the browser interface to remain available while the calculation runs.

## 6. Interpretation

The Web Worker calculation took longer than the main-thread calculation in this test. Its total request time also includes Worker startup and data transfer overhead.

This does not mean the Worker is ineffective. Its main benefit is moving computational work away from the browser's main thread. This is especially useful for heavier calculations that could otherwise delay interface updates and user interactions.

## 7. Conclusion

The WRK requirement was demonstrated successfully:

- 100,000 records were processed by both approaches.
- Both approaches produced equivalent results.
- Main-thread and Worker execution times were measured.
- Main-thread timer delay was recorded as a responsiveness indicator.
- Worker startup and data-transfer overhead were included in the total request time.

Further experiments with larger or more computationally intensive workloads could provide a clearer comparison of responsiveness.