export function median(numbers) {
  if (numbers.length === 0) return null;

  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

// Two analysis results are equal when every number is identical.
export function resultsEqual(first, second) {
  return JSON.stringify(first) === JSON.stringify(second);
}

export const MODE_LABELS = {
  main: 'Main thread',
  'worker-copy': 'Worker (copy)',
  'worker-transfer': 'Worker (transfer)',
};

// true = every run matched the main-thread result, false = at least one
// differed, null = no main-thread reference was available to compare with.
export function combineIdentical(runs) {
  if (runs.some((run) => run.identicalToMain === false)) return false;
  if (runs.some((run) => run.identicalToMain === null)) return null;
  return true;
}

export function sameResultLabel(identical) {
  if (identical === true) return 'yes';
  if (identical === false) return 'NO';
  return 'n/a';
}

// Collapse repeated runs into one row per (size, mode) using medians.
export function aggregateRuns(runs) {
  const groups = new Map();

  for (const run of runs) {
    const key = `${run.size}|${run.mode}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(run);
  }

  return [...groups.values()].map((group) => ({
    size: group[0].size,
    mode: group[0].mode,
    runs: group.length,
    computeMs: median(group.map((run) => run.computeMs)),
    totalMs: median(group.map((run) => run.totalMs)),
    transferMs: median(group.map((run) => run.transferMs)),
    maxGapMs: median(group.map((run) => run.responsiveness.maxGapMs)),
    framesOver50ms: median(group.map((run) => run.responsiveness.framesOver50ms)),
    longTaskMaxMs: group[0].responsiveness.longTasks
      ? median(group.map((run) => run.responsiveness.longTasks.maxMs))
      : null,
    identical: combineIdentical(group),
  }));
}

function cell(value, digits = 1) {
  return value === null || value === undefined ? 'n/a' : Number(value).toFixed(digits);
}

// Markdown table that can be pasted straight into docs/wrk-benchmark-results.md.
export function toMarkdownTable(rows) {
  const header = [
    '| Records | Mode | Compute (ms) | Total (ms) | Transfer (ms) | Max frame gap (ms) | Frames >50 ms | Longest long task (ms) | Same result |',
    '|---:|---|---:|---:|---:|---:|---:|---:|:---:|',
  ];

  const lines = rows.map(
    (row) =>
      `| ${row.size.toLocaleString('en-US')} | ${MODE_LABELS[row.mode]} | ` +
      `${cell(row.computeMs)} | ${cell(row.totalMs)} | ${cell(row.transferMs, 2)} | ` +
      `${cell(row.maxGapMs)} | ${cell(row.framesOver50ms, 0)} | ` +
      `${cell(row.longTaskMaxMs)} | ${sameResultLabel(row.identical)} |`
  );

  return [...header, ...lines].join('\n');
}
