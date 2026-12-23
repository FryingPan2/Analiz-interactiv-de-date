import { useCallback, useEffect, useRef, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchDatasets, fetchValues } from '../../api/datasets.js';
import { formatNumber } from '../../utils/format.js';
import { formatCompact } from '../../utils/aggregations.js';
import LiveIndicator from './LiveIndicator.jsx';
import { runInWorker, runOnMainThread } from './runners.js';
import { createResponsivenessMonitor } from './responsiveness.js';
import {
  MODE_LABELS,
  aggregateRuns,
  sameResultLabel,
  resultsEqual,
  toMarkdownTable,
} from './benchmarkReport.js';

const SIZE_CHOICES = [10000, 50000, 100000];
const ITERATION_CHOICES = [200, 500, 1000, 2000];
const BENCHMARK_MODES = ['main', 'worker-copy', 'worker-transfer'];

function pause(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function Metric({ label, value }) {
  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

export default function WrkLab() {
  const [datasets, setDatasets] = useState([]);
  const [datasetId, setDatasetId] = useState('');
  const [data, setData] = useState(null); // { values, bytes, loadMs }
  const [loadingData, setLoadingData] = useState(false);

  const [size, setSize] = useState(100000);
  const [iterations, setIterations] = useState(1000);
  const [repeats, setRepeats] = useState(3);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null); // 0..1 or null
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [lastRun, setLastRun] = useState(null);
  const [benchmarkRuns, setBenchmarkRuns] = useState([]);
  const [copied, setCopied] = useState(false);

  const controllerRef = useRef(null);
  const stopRequestedRef = useRef(false);
  const referenceRef = useRef(new Map()); // main-thread results by size|iterations

  // Load the dataset list, then the values of the first dataset.
  useEffect(() => {
    const controller = new AbortController();

    fetchDatasets(controller.signal)
      .then((response) => {
        setDatasets(response.datasets);
        if (response.datasets.length > 0) {
          setDatasetId(String(response.datasets[0].id));
        }
      })
      .catch((fetchError) => {
        if (fetchError.name !== 'AbortError') setError(fetchError.message);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!datasetId) return undefined;

    const controller = new AbortController();
    setLoadingData(true);
    setData(null);
    setError('');
    referenceRef.current = new Map();

    const startedAt = performance.now();

    fetchValues(datasetId, {}, controller.signal)
      .then(({ values, bytes }) => {
        setData({ values, bytes, loadMs: performance.now() - startedAt });
        setLoadingData(false);
      })
      .catch((fetchError) => {
        if (fetchError.name === 'AbortError') return;
        setError(fetchError.message);
        setLoadingData(false);
      });

    return () => controller.abort();
  }, [datasetId]);

  // Stop any running worker when leaving the page.
  useEffect(() => () => controllerRef.current?.abort(), []);

  // One measured run: fresh copy of the data, responsiveness monitor, timing.
  const executeRun = useCallback(
    async (mode, runSize, runIterations, { onProgress, signal } = {}) => {
      const values = data.values.slice(0, Math.min(runSize, data.values.length));
      // Read the length now: a transferred buffer is detached afterwards
      // and its typed array then reports a length of 0.
      const recordCount = values.length;
      const options = { bootstrapIterations: runIterations };
      const monitor = createResponsivenessMonitor();

      await monitor.start();
      const startedAt = performance.now();
      let outcome;

      try {
        outcome =
          mode === 'main'
            ? runOnMainThread(values, options)
            : await runInWorker(values, options, {
                transfer: mode === 'worker-transfer',
                onProgress,
                signal,
              });
      } catch (runError) {
        await monitor.stop();
        throw runError;
      }

      const totalMs = performance.now() - startedAt;
      const responsiveness = await monitor.stop();

      const key = `${recordCount}|${runIterations}`;
      if (mode === 'main') referenceRef.current.set(key, outcome.result);
      const reference = referenceRef.current.get(key);

      return {
        size: recordCount,
        iterations: runIterations,
        mode,
        ...outcome,
        totalMs,
        responsiveness,
        identicalToMain: reference ? resultsEqual(reference, outcome.result) : null,
      };
    },
    [data]
  );

  async function handleSingleRun(mode) {
    setBusy(true);
    setError('');
    setProgress(mode === 'main' ? null : 0);
    setStatus(
      mode === 'main'
        ? 'Running on the main thread - the page will freeze until it finishes…'
        : 'Running in a Web Worker - the page stays usable…'
    );

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      const run = await executeRun(mode, size, iterations, {
        onProgress: setProgress,
        signal: controller.signal,
      });
      setLastRun(run);
      setStatus('Finished.');
    } catch (runError) {
      if (runError.name === 'AbortError') {
        setStatus('Cancelled: the worker was terminated and the page never froze.');
      } else {
        setError(runError.message);
        setStatus('');
      }
    } finally {
      controllerRef.current = null;
      setProgress(null);
      setBusy(false);
    }
  }

  async function handleBenchmark() {
    const sizes = [...new Set([...SIZE_CHOICES.filter((s) => s <= data.values.length)])];

    setBusy(true);
    setError('');
    setBenchmarkRuns([]);
    setCopied(false);
    stopRequestedRef.current = false;
    referenceRef.current = new Map();

    const total = sizes.length * BENCHMARK_MODES.length * repeats;
    const runs = [];
    let completed = 0;

    try {
      setStatus('Warm-up run (not recorded)…');
      setProgress(0);
      await executeRun('worker-copy', sizes[0], 50);
      await executeRun('main', sizes[0], 50);

      for (const runSize of sizes) {
        for (let repeat = 0; repeat < repeats; repeat += 1) {
          for (const mode of BENCHMARK_MODES) {
            if (stopRequestedRef.current) throw new Error('stopped');

            setStatus(
              `Run ${completed + 1} of ${total}: ${MODE_LABELS[mode]}, ` +
                `${runSize.toLocaleString('en-US')} records`
            );

            const controller = new AbortController();
            controllerRef.current = controller;

            runs.push(
              await executeRun(mode, runSize, iterations, { signal: controller.signal })
            );

            completed += 1;
            setProgress(completed / total);
            setBenchmarkRuns([...runs]);
            await pause(100); // let the page repaint between runs
          }
        }
      }

      setStatus(`Benchmark finished: ${total} measured runs.`);
    } catch (runError) {
      if (runError.message === 'stopped' || runError.name === 'AbortError') {
        setStatus('Benchmark stopped. Partial results are shown below.');
      } else {
        setError(runError.message);
        setStatus('');
      }
    } finally {
      controllerRef.current = null;
      setProgress(null);
      setBusy(false);
    }
  }

  function handleCancel() {
    stopRequestedRef.current = true;
    controllerRef.current?.abort();
  }

  async function handleCopy(markdown) {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
    } catch {
      setError('Could not copy automatically. Select the table text below and copy it.');
    }
  }

  const rows = aggregateRuns(benchmarkRuns);
  const markdown = rows.length > 0 ? toMarkdownTable(rows) : '';
  const maxRows = Math.max(...rows.map((row) => row.size), 0);
  const mainRow = rows.find((row) => row.size === maxRows && row.mode === 'main');
  const workerRow = rows.find((row) => row.size === maxRows && row.mode === 'worker-transfer');

  return (
    <div className="wrk-lab">
      <div className="card">
        <h2>Setup</h2>

        <div className="filter-bar">
          <label>
            Dataset
            <select
              value={datasetId}
              onChange={(event) => setDatasetId(event.target.value)}
              disabled={busy}
            >
              {datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Records
            <select
              value={size}
              onChange={(event) => setSize(Number(event.target.value))}
              disabled={busy}
            >
              {SIZE_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {choice.toLocaleString('en-US')}
                </option>
              ))}
            </select>
          </label>

          <label>
            Bootstrap iterations
            <select
              value={iterations}
              onChange={(event) => setIterations(Number(event.target.value))}
              disabled={busy}
            >
              {ITERATION_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {choice.toLocaleString('en-US')}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loadingData && <p className="status-message">Downloading values…</p>}

        {data && (
          <p className="status-message">
            Loaded {data.values.length.toLocaleString('en-US')} values (
            {(data.bytes / 1024).toFixed(0)} KB binary) in {data.loadMs.toFixed(0)} ms.
            The calculation resamples the data {iterations.toLocaleString('en-US')} times
            (a bootstrap confidence interval) and also computes statistics,
            percentiles and a histogram.
          </p>
        )}
      </div>

      <div className="card">
        <h2>Is the page responsive?</h2>
        <LiveIndicator />
      </div>

      <div className="card">
        <h2>Single run</h2>

        <div className="benchmark-actions">
          <button type="button" disabled={!data || busy} onClick={() => handleSingleRun('main')}>
            Run on main thread
          </button>
          <button
            type="button"
            disabled={!data || busy}
            onClick={() => handleSingleRun('worker-transfer')}
          >
            Run in Web Worker
          </button>
          <button type="button" disabled={!busy} onClick={handleCancel}>
            Cancel
          </button>
        </div>

        {progress !== null && (
          <progress className="run-progress" value={progress} max={1}>
            {Math.round(progress * 100)}%
          </progress>
        )}

        {status && <p className="status-message">{status}</p>}

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}

        {lastRun && (
          <>
            <h3>
              Last run: {MODE_LABELS[lastRun.mode]},{' '}
              {lastRun.size.toLocaleString('en-US')} records
            </h3>

            <div className="stat-tiles">
              <Metric label="Compute time" value={`${lastRun.computeMs.toFixed(1)} ms`} />
              <Metric label="Total time" value={`${lastRun.totalMs.toFixed(1)} ms`} />
              <Metric label="Longest frozen gap" value={`${lastRun.responsiveness.maxGapMs.toFixed(0)} ms`} />
              <Metric label="Frames over 50 ms" value={lastRun.responsiveness.framesOver50ms} />
              <Metric
                label="Longest long task"
                value={
                  lastRun.responsiveness.longTasks
                    ? `${lastRun.responsiveness.longTasks.maxMs.toFixed(0)} ms`
                    : 'n/a'
                }
              />
              <Metric
                label="Same result as main thread"
                value={
                  lastRun.identicalToMain === null
                    ? 'run main first'
                    : lastRun.identicalToMain
                      ? 'yes'
                      : 'NO'
                }
              />
            </div>

            <div className="stat-tiles">
              <Metric label="Mean" value={formatNumber(lastRun.result.mean)} />
              <Metric label="Std deviation" value={formatNumber(lastRun.result.standardDeviation)} />
              <Metric label="Median (p50)" value={formatNumber(lastRun.result.percentiles.p50)} />
              <Metric label="p95" value={formatNumber(lastRun.result.percentiles.p95)} />
              <Metric
                label="95% CI of the mean"
                value={`${formatNumber(lastRun.result.bootstrap.ci95Low)} – ${formatNumber(
                  lastRun.result.bootstrap.ci95High
                )}`}
              />
            </div>

            <div className="chart-area" role="img" aria-label="Histogram of record values">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={lastRun.result.histogram.counts.map((count, index) => ({
                    label: formatCompact(
                      lastRun.result.histogram.minimum +
                        index * lastRun.result.histogram.binWidth
                    ),
                    count,
                  }))}
                  margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
                >
                  <XAxis dataKey="label" tickLine={false} tick={{ fontSize: 11, fill: '#5a6475' }} />
                  <YAxis tickLine={false} axisLine={false} tickFormatter={formatCompact} width={48} tick={{ fontSize: 11, fill: '#5a6475' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#257de0" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h2>Full benchmark</h2>
        <p>
          Runs every combination of 10,000 / 50,000 / 100,000 records and three modes
          (main thread, worker with copy, worker with zero-copy transfer),{' '}
          <label className="inline-label">
            <select
              value={repeats}
              onChange={(event) => setRepeats(Number(event.target.value))}
              disabled={busy}
            >
              {[1, 3, 5].map((choice) => (
                <option key={choice} value={choice}>
                  {choice}
                </option>
              ))}
            </select>{' '}
            repetitions each
          </label>
          . The page freezes on purpose during the main-thread runs. Keep this tab visible
          and do not touch the page until it finishes.
        </p>

        <div className="benchmark-actions">
          <button type="button" disabled={!data || busy} onClick={handleBenchmark}>
            Run full benchmark
          </button>
          <button type="button" disabled={!busy} onClick={handleCancel}>
            Stop
          </button>
        </div>

        {rows.length > 0 && (
          <>
            {mainRow && workerRow && (
              <p className="status-message">
                At {maxRows.toLocaleString('en-US')} records the page was frozen for up to{' '}
                <strong>{mainRow.maxGapMs.toFixed(0)} ms</strong> on the main thread, against{' '}
                <strong>{workerRow.maxGapMs.toFixed(0)} ms</strong> with a worker.
              </p>
            )}

            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="numeric">Records</th>
                    <th>Mode</th>
                    <th className="numeric">Compute (ms)</th>
                    <th className="numeric">Total (ms)</th>
                    <th className="numeric">Transfer (ms)</th>
                    <th className="numeric">Max frame gap (ms)</th>
                    <th className="numeric">Frames &gt;50 ms</th>
                    <th>Same result</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.size}-${row.mode}`}>
                      <td className="numeric">{row.size.toLocaleString('en-US')}</td>
                      <td>{MODE_LABELS[row.mode]}</td>
                      <td className="numeric">{row.computeMs.toFixed(1)}</td>
                      <td className="numeric">{row.totalMs.toFixed(1)}</td>
                      <td className="numeric">{row.transferMs.toFixed(2)}</td>
                      <td className="numeric">{row.maxGapMs.toFixed(1)}</td>
                      <td className="numeric">{row.framesOver50ms}</td>
                      <td>{sameResultLabel(row.identical)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="status-message">Medians of {repeats} run(s) per row.</p>

            <div className="benchmark-actions">
              <button type="button" onClick={() => handleCopy(markdown)}>
                {copied ? 'Copied!' : 'Copy as Markdown'}
              </button>
            </div>

            <pre className="markdown-output">{markdown}</pre>
          </>
        )}
      </div>
    </div>
  );
}
