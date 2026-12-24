// Runs the whole load-test campaign and writes docs/load-test-output.md.
//
//   npm run load              three levels (5, 25, 50 virtual users) and the saturation experiment (about 13 minutes)
//   npm run load:smoke        the same scripts for a few seconds each, to check that everything works
//   node tests/load/run.js --only=low,high      only some runs (low, medium, high, saturation)
//   node tests/load/run.js --report-only        rebuild the report from tests/load/results without running
//
// It starts its own server on port 3200 (LOAD_PORT) on the seeded development database, with a monitor
// loaded into the server process, so that CPU, memory and event-loop delay are recorded for every run.
// Stop `npm run dev` first: a second server on the same machine would distort the measurements.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { LEVELS, OBJECTIVES, OPERATIONS, SATURATION, SESSION, WEIGHTS, p95Objective } from './profile.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const resultsDirectory = path.join(here, 'results');
const monitorFile = path.join(resultsDirectory, 'server-resources.csv');
const metaFile = path.join(resultsDirectory, 'meta.json');
const reportFile = path.join(root, 'docs', 'load-test-output.md');

const args = process.argv.slice(2);
const smoke = args.includes('--smoke');
const reportOnly = args.includes('--report-only');
const onlyArgument = args.find((argument) => argument.startsWith('--only='));
const requested = onlyArgument ? onlyArgument.slice('--only='.length).split(',').filter(Boolean) : null;

const PORT = process.env.LOAD_PORT || '3200';
const BASE_URL = `http://localhost:${PORT}`;
const COOL_DOWN_MS = smoke ? 2000 : 15000;

// Saturation settings, the same defaults as in saturation.js (passed on to k6 below).
const SATURATION_STEPS = (process.env.STEPS || (smoke ? '5,10' : SATURATION.defaultSteps.join(',')))
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => value > 0);
const SATURATION_STEP_SECONDS = Number(process.env.STEP_SECONDS || (smoke ? 6 : SATURATION.defaultStepSeconds));

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// --------------------------------------------------------------- helpers
function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function ms(value, digits = 1) {
  return value === undefined || value === null || Number.isNaN(value) ? 'n/a' : Number(value).toFixed(digits);
}

function percent(value, digits = 2) {
  return value === undefined || value === null ? 'n/a' : `${(value * 100).toFixed(digits)} %`;
}

function values(summary, name) {
  return summary.metrics[name] || null;
}

// --------------------------------------------------------------- server
async function waitForHealth() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${BASE_URL}/api/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // not ready yet
    }
    await sleep(500);
  }

  fail(`The server did not answer on ${BASE_URL}/api/health within 30 seconds.`);
}

function startServer() {
  const preload = pathToFileURL(path.join(here, 'monitor-preload.js')).href;

  const child = spawn(process.execPath, ['--import', preload, 'server/src/server.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT,
      NODE_ENV: 'development',
      SESSION_SECRET: 'load-test-only-secret',
      LOAD_MONITOR_FILE: monitorFile,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });

  child.on('error', (error) => fail(`Could not start the server: ${error.message}`));

  return child;
}

async function prepareUser() {
  const credentials = {
    username: process.env.LOAD_USER || 'load_test_user',
    email: `${process.env.LOAD_USER || 'load_test_user'}@example.com`,
    password: process.env.LOAD_PASSWORD || 'LoadTestPass123!',
  };
  const headers = { 'Content-Type': 'application/json' };

  await fetch(`${BASE_URL}/api/auth/register`, { method: 'POST', headers, body: JSON.stringify(credentials) });

  const login = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ username: credentials.username, password: credentials.password }),
  });

  if (!login.ok) {
    fail(`Could not log in as ${credentials.username} (HTTP ${login.status}).`);
  }

  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const datasets = await (await fetch(`${BASE_URL}/api/datasets`, { headers: { Cookie: cookie } })).json();
  const largest = Math.max(0, ...datasets.datasets.map((dataset) => dataset.recordCount));

  if (largest < 100000) {
    console.warn(`\nWarning: the largest dataset has ${largest} records, the brief asks for 100,000. Run: npm run seed\n`);
  }

  return largest;
}

// --------------------------------------------------------------- k6
function k6Version() {
  const result = spawnSync('k6', ['version'], { encoding: 'utf8' });

  if (result.error || result.status !== 0) {
    return null;
  }

  return result.stdout.trim().split('\n')[0];
}

function runK6(name, script, environment) {
  return new Promise((resolve) => {
    const summaryFile = path.join(resultsDirectory, `${name}-summary.json`);
    fs.rmSync(summaryFile, { force: true });

    const variables = { BASE_URL, SUMMARY_FILE: summaryFile, ...environment };
    const k6Arguments = ['run'];

    for (const [key, value] of Object.entries(variables)) {
      k6Arguments.push('-e', `${key}=${value}`);
    }

    k6Arguments.push(path.join(here, script));

    console.log(`\n>>> k6 ${name}\n`);

    const child = spawn('k6', k6Arguments, { cwd: root, stdio: 'inherit' });
    child.on('error', (error) => fail(`Could not run k6: ${error.message}`));
    child.on('exit', (code) => resolve({ exitCode: code, summaryFile, finishedAt: Date.now() }));
  });
}

// --------------------------------------------------------------- campaign
async function runCampaign() {
  const version = k6Version();

  if (!version) {
    fail(
      'k6 was not found. Install it from https://grafana.com/docs/k6/latest/set-up/install-k6/\n' +
        '(Windows: winget install k6, or choco install k6) and open a new terminal.'
    );
  }

  if (!fs.existsSync(path.join(root, 'server', 'data', 'database.sqlite'))) {
    fail('server/data/database.sqlite not found. Run: npm run seed');
  }

  const plan = [
    ...Object.keys(LEVELS).map((level) => ({ name: level, kind: 'level', level })),
    { name: 'saturation', kind: 'saturation' },
  ].filter((run) => !requested || requested.includes(run.name));

  if (plan.length === 0) {
    fail('Nothing to run. --only accepts: low, medium, high, saturation.');
  }

  fs.mkdirSync(resultsDirectory, { recursive: true });

  // A complete campaign starts with an empty resource file; a partial one (--only) adds to it.
  if (!requested) {
    fs.rmSync(monitorFile, { force: true });
  }

  const server = startServer();
  const stopServer = () => server.kill();
  process.on('SIGINT', () => {
    stopServer();
    process.exit(130);
  });

  const runs = [];
  let datasetRecords = 0;

  try {
    await waitForHealth();
    datasetRecords = await prepareUser();
    console.log(`Server ready on ${BASE_URL}. Largest dataset: ${datasetRecords.toLocaleString('en-US')} records.`);

    for (const run of plan) {
      const environment = smoke ? { SMOKE: '1' } : {};

      if (run.kind === 'level') {
        environment.LEVEL = run.level;
      } else {
        environment.STEPS = SATURATION_STEPS.join(',');
        environment.STEP_SECONDS = String(SATURATION_STEP_SECONDS);

        if (process.env.MAX_VUS) {
          environment.MAX_VUS = process.env.MAX_VUS;
        }
      }

      const result = await runK6(run.name, run.kind === 'level' ? 'workload.js' : 'saturation.js', environment);

      runs.push({ ...run, ...result });

      await sleep(COOL_DOWN_MS);
    }
  } finally {
    stopServer();
  }

  // With --only the new runs replace runs of the same name and the others are kept.
  const previous = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : { runs: [] };
  const finished = runs.map(({ name, kind, level, exitCode, summaryFile, finishedAt }) => ({
    name,
    kind,
    level,
    exitCode,
    summaryFile: path.basename(summaryFile),
    finishedAt,
  }));
  const kept = (requested ? previous.runs : []).filter((run) => !finished.some((entry) => entry.name === run.name));
  const order = ['low', 'medium', 'high', 'saturation'];

  fs.writeFileSync(
    metaFile,
    JSON.stringify(
      {
        ...(requested ? previous : {}),
        generatedAt: new Date().toISOString(),
        smoke,
        k6: version,
        datasetRecords,
        port: PORT,
        saturationSteps: SATURATION_STEPS,
        saturationStepSeconds: SATURATION_STEP_SECONDS,
        runs: [...kept, ...finished].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)),
      },
      null,
      2
    )
  );
}

// --------------------------------------------------------------- resource windows
function readMonitor() {
  if (!fs.existsSync(monitorFile)) {
    return [];
  }

  const [header, ...lines] = fs.readFileSync(monitorFile, 'utf8').trim().split(/\r?\n/);
  const columns = header.split(',');

  return lines.map((line) => Object.fromEntries(line.split(',').map((cell, index) => [columns[index], Number(cell)])));
}

function resourceWindow(samples, from, to) {
  const rows = samples.filter((row) => row.timestamp_ms >= from && row.timestamp_ms <= to);

  if (rows.length === 0) {
    return null;
  }

  const average = (key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  const maximum = (key) => Math.max(...rows.map((row) => row[key]));

  return {
    samples: rows.length,
    cpuAverage: average('process_cpu_percent'),
    cpuMaximum: maximum('process_cpu_percent'),
    rssMaximum: maximum('rss_mb'),
    delayP99: maximum('event_loop_delay_p99_ms'),
    delayMaximum: maximum('event_loop_delay_max_ms'),
    systemAverage: average('system_cpu_percent'),
  };
}

// --------------------------------------------------------------- report
function levelTables(levelRuns, samples) {
  const lines = [];

  lines.push('| Level | Virtual users | Duration | Requests | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Error rate | Sessions | Objectives |');
  lines.push('|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');

  const resources = [];

  for (const run of levelRuns) {
    const level = LEVELS[run.level];
    const summary = run.summary;
    const duration = values(summary, 'http_req_duration');
    const requests = values(summary, 'http_reqs');
    const failed = values(summary, 'http_req_failed');
    const iterations = values(summary, 'iterations');

    const breaches = [];

    if (failed && failed.rate >= OBJECTIVES.maxErrorRate) {
      breaches.push(`errors ${percent(failed.rate)}`);
    }

    for (const operation of OPERATIONS) {
      const trend = values(summary, `http_req_duration{op:${operation}}`);

      if (trend && trend['p(95)'] >= p95Objective(operation)) {
        breaches.push(`${operation} p95 ${ms(trend['p(95)'], 0)} ms`);
      }
    }

    lines.push(
      `| ${level.label} | ${level.vus} | ${smoke || meta.smoke ? '10 s (smoke)' : level.duration} | ${requests ? requests.count : 'n/a'} | ` +
        `${requests ? ms(requests.rate) : 'n/a'} | ${duration ? ms(duration.med) : 'n/a'} | ${duration ? ms(duration['p(95)']) : 'n/a'} | ` +
        `${duration ? ms(duration['p(99)']) : 'n/a'} | ${duration ? ms(duration.max) : 'n/a'} | ${failed ? percent(failed.rate) : 'n/a'} | ` +
        `${iterations ? iterations.count : 'n/a'} | ${breaches.length === 0 ? 'met' : `**missed:** ${breaches.join('; ')}`} |`
    );

    const testStart = run.finishedAt - (summary.testRunDurationMs || 0);
    resources.push({ level, window: resourceWindow(samples, testStart, run.finishedAt) });
  }

  lines.push('');
  lines.push('### Per-operation latency');
  lines.push('');

  const header = levelRuns.map((run) => `${LEVELS[run.level].label} p50 / p95 (n)`).join(' | ');
  lines.push(`| Operation | Objective p95 (ms) | ${header} |`);
  lines.push(`|---|---:|${levelRuns.map(() => '---:').join('|')}|`);

  for (const operation of OPERATIONS) {
    const cells = levelRuns.map((run) => {
      const trend = values(run.summary, `http_req_duration{op:${operation}}`);
      const count = values(run.summary, `http_reqs{op:${operation}}`);

      return trend && count ? `${ms(trend.med)} / ${ms(trend['p(95)'])} (${count.count})` : 'n/a';
    });

    lines.push(`| ${operation} | ${p95Objective(operation)} | ${cells.join(' | ')} |`);
  }

  lines.push('');
  lines.push('### Server resources during each level');
  lines.push('');
  lines.push('| Level | CPU of the server process, average / peak (% of one core) | Peak memory (RSS, MB) | Event-loop delay p99, worst second (ms) | Event-loop delay, longest (ms) | Whole-machine CPU, average (%) |');
  lines.push('|---|---:|---:|---:|---:|---:|');

  for (const { level, window } of resources) {
    lines.push(
      window
        ? `| ${level.label} | ${ms(window.cpuAverage)} / ${ms(window.cpuMaximum)} | ${ms(window.rssMaximum)} | ${ms(window.delayP99)} | ${ms(window.delayMaximum)} | ${ms(window.systemAverage)} |`
        : `| ${level.label} | n/a | n/a | n/a | n/a | n/a |`
    );
  }

  return lines;
}

function saturationSection(run, samples) {
  const summary = run.summary;
  const durationMs = summary.testRunDurationMs || 0;
  const testStart = run.finishedAt - durationMs;
  const stepCount = Object.keys(summary.metrics).filter((name) => /^http_reqs\{step:s\d+\}$/.test(name)).length;
  const stepSeconds = meta.saturationStepSeconds || SATURATION.defaultStepSeconds;
  const lines = [];

  const dropped = values(summary, 'dropped_iterations');
  const maxVus = values(summary, 'vus_max');

  lines.push(
    `Steps of ${stepSeconds} s; each iteration is one request from the same mix. ` +
      `A step counts as **healthy** when the error rate is below ${OBJECTIVES.maxErrorRate * 100} %, ` +
      `at least 95 % of the requested rate is achieved and p95 is at most ${OBJECTIVES.p95Ms.aggregations} ms.`
  );
  lines.push('');
  lines.push('| Step | Requested (req/s) | Achieved (req/s) | p50 (ms) | p95 (ms) | Max (ms) | Error rate | Server CPU avg / peak (% of a core) | Event-loop delay p99 (ms) | Whole-machine CPU (%) | Healthy |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|');

  let sustainable = null;
  let firstUnhealthy = null;
  const targets = (run.summary.requestedSteps || []).slice();

  for (let index = 0; index < stepCount; index += 1) {
    const tag = `s${index + 1}`;
    const duration = values(summary, `http_req_duration{step:${tag}}`);
    const requests = values(summary, `http_reqs{step:${tag}}`);
    const failed = values(summary, `http_req_failed{step:${tag}}`);
    const target = targets[index] ?? null;
    const achieved = requests ? requests.count / stepSeconds : null;
    const window = resourceWindow(
      samples,
      testStart + index * stepSeconds * 1000 + 2000,
      testStart + (index + 1) * stepSeconds * 1000
    );

    const healthy =
      requests &&
      duration &&
      failed.rate < OBJECTIVES.maxErrorRate &&
      duration['p(95)'] <= OBJECTIVES.p95Ms.aggregations &&
      (target === null || achieved >= 0.95 * target);

    if (healthy && firstUnhealthy === null) {
      sustainable = { step: tag, target, achieved };
    } else if (!healthy && firstUnhealthy === null) {
      firstUnhealthy = { step: tag, target, achieved, window };
    }

    lines.push(
      `| ${tag} | ${target ?? 'n/a'} | ${ms(achieved)} | ${duration ? ms(duration.med) : 'n/a'} | ${duration ? ms(duration['p(95)']) : 'n/a'} | ` +
        `${duration ? ms(duration.max) : 'n/a'} | ${failed ? percent(failed.rate) : 'n/a'} | ` +
        `${window ? `${ms(window.cpuAverage)} / ${ms(window.cpuMaximum)}` : 'n/a'} | ${window ? ms(window.delayP99) : 'n/a'} | ` +
        `${window ? ms(window.systemAverage) : 'n/a'} | ${healthy ? 'yes' : 'no'} |`
    );
  }

  // A run in which (nearly) everything failed measured the failure, not the capacity.
  const stepErrors = Array.from({ length: stepCount }, (_, index) => values(summary, `http_req_failed{step:s${index + 1}}`));
  if (stepCount > 0 && stepErrors.every((entry) => entry && entry.rate > 0.5)) {
    lines.push('');
    lines.push(
      '> **Invalid experiment:** more than half of the requests failed in every step, and fast. ' +
        'That points to a setup problem (for example, requests answered 401 because the session was not accepted), ' +
        'not to saturation. Do not use these numbers.'
    );
  }

  lines.push('');
  lines.push(`- Iterations that k6 could not start because every virtual user was busy (\`dropped_iterations\`): ${dropped ? dropped.count : 0}`);
  lines.push(`- Largest number of virtual users k6 needed: ${maxVus ? maxVus.max ?? maxVus.value : 'n/a'}`);
  lines.push(
    sustainable
      ? `- Last healthy step: ${sustainable.step} (${sustainable.target ?? '?'} req/s requested, ${ms(sustainable.achieved)} req/s achieved).`
      : '- No step was healthy.'
  );
  lines.push(
    firstUnhealthy
      ? `- First unhealthy step: ${firstUnhealthy.step} (${firstUnhealthy.target ?? '?'} req/s requested, ${ms(firstUnhealthy.achieved)} req/s achieved).`
      : '- Every step was healthy: the largest requested rate is below the saturation point; raise it with `-e STEPS=...`.'
  );

  if (firstUnhealthy && firstUnhealthy.window) {
    const window = firstUnhealthy.window;
    lines.push('');
    lines.push('Indicators at the first unhealthy step (indications, not proof):');

    if (window.delayP99 > 50) {
      lines.push(`- Event-loop delay p99 reached ${ms(window.delayP99)} ms: the JavaScript thread of the server is saturated.`);
    } else {
      lines.push(`- Event-loop delay stayed low (p99 ${ms(window.delayP99)} ms): the JavaScript thread was not the limit.`);
    }

    if (window.cpuAverage > 100) {
      lines.push(`- The server process used ${ms(window.cpuAverage)} % of a core on average, so more than one thread was busy (SQLite and bcrypt run in the libuv thread pool).`);
    } else if (window.cpuAverage > 85) {
      lines.push(`- The server process used ${ms(window.cpuAverage)} % of one core: it is CPU-bound.`);
    } else {
      lines.push(`- The server process used only ${ms(window.cpuAverage)} % of a core: requests were waiting (thread pool or database) rather than computing.`);
    }

    if (window.systemAverage > 90) {
      lines.push(`- The whole machine was ${ms(window.systemAverage)} % busy: k6 and the server compete for the same CPU, so the measured limit may be lower than the real one.`);
    }
  }

  lines.push('');
  lines.push('### Per-operation latency during saturation (all steps together)');
  lines.push('');
  lines.push('| Operation | Requests | p50 (ms) | p95 (ms) | Max (ms) | Error rate |');
  lines.push('|---|---:|---:|---:|---:|---:|');

  for (const operation of OPERATIONS) {
    const trend = values(summary, `http_req_duration{op:${operation}}`);
    const count = values(summary, `http_reqs{op:${operation}}`);
    const failed = values(summary, `http_req_failed{op:${operation}}`);

    if (trend && count && count.count > 0) {
      lines.push(`| ${operation} | ${count.count} | ${ms(trend.med)} | ${ms(trend['p(95)'])} | ${ms(trend.max)} | ${failed ? percent(failed.rate) : 'n/a'} |`);
    }
  }

  return lines;
}

let meta = {};

function buildReport() {
  if (!fs.existsSync(metaFile)) {
    fail('No results found. Run the load test first: npm run load');
  }

  meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));

  const samples = readMonitor();
  const runs = meta.runs.map((run) => ({
    ...run,
    summary: JSON.parse(fs.readFileSync(path.join(resultsDirectory, run.summaryFile), 'utf8')),
  }));

  const levelRuns = runs.filter((run) => run.kind === 'level');
  const saturationRun = runs.find((run) => run.kind === 'saturation');

  const cpu = os.cpus();
  const lines = [];

  lines.push('# Load test output (generated)');
  lines.push('');
  lines.push(`Generated by \`npm run load\` on ${meta.generatedAt}${meta.smoke ? ' — **SMOKE RUN: durations are only a few seconds, do not use these numbers**' : ''}.`);
  lines.push('');
  lines.push('## Environment');
  lines.push('');
  lines.push(`- CPU: ${cpu[0].model.trim()} (${cpu.length} logical cores)`);
  lines.push(`- Memory: ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB`);
  lines.push(`- OS: ${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`);
  lines.push(`- Node.js: ${process.version}`);
  lines.push(`- Load generator: ${meta.k6}`);
  lines.push(`- Application: one Node.js process (Express 5, Sequelize, SQLite file), development mode, request logging on, port ${meta.port}`);
  lines.push('- The load generator and the server run on the **same machine**, so they share its CPU');
  lines.push(`- Data: ${Number(meta.datasetRecords).toLocaleString('en-US')} records in the largest dataset (seeded, same data on every machine); indexes as in ADR-002`);
  lines.push('');
  lines.push('## Workload');
  lines.push('');
  lines.push(
    `One iteration is one user session: log in, list datasets, load filters and the first page, then ${SESSION.operations} operations picked by weight, ` +
      `with ${SESSION.thinkSecondsMin}–${SESSION.thinkSecondsMax} s of think time between them. ` +
      `New users start spread over ${SESSION.firstStartSpreadSeconds} s.`
  );
  lines.push('');
  lines.push('| Operation | Weight |');
  lines.push('|---|---:|');

  for (const [name, weight] of Object.entries(WEIGHTS)) {
    lines.push(`| ${name} | ${weight} % |`);
  }

  lines.push('');
  lines.push(
    `Objectives (stated by the team): error rate below ${OBJECTIVES.maxErrorRate * 100} %; p95 below ${OBJECTIVES.p95Ms.default} ms for listing, filtering and paging, ` +
      `${OBJECTIVES.p95Ms.aggregations} ms for aggregations, ${OBJECTIVES.p95Ms.login} ms for login.`
  );
  lines.push('');

  if (levelRuns.length > 0) {
    lines.push('## 1. Three load levels');
    lines.push('');
    lines.push(...levelTables(levelRuns, samples));
    lines.push('');
  }

  if (saturationRun) {
    saturationRun.summary.requestedSteps = meta.saturationSteps || SATURATION.defaultSteps;
    lines.push('## 2. Saturation experiment');
    lines.push('');
    lines.push(...saturationSection(saturationRun, samples));
    lines.push('');
  }

  lines.push('## Notes');
  lines.push('');
  lines.push('- Compare the levels with each other, not the absolute numbers with another computer.');
  lines.push('- `k6` exit codes: ' + runs.map((run) => `${run.name} ${run.exitCode}`).join(', ') + ' (99 means that at least one objective was missed).');
  lines.push('- Raw data: `tests/load/results/` (k6 summaries and the one-second server samples).');

  fs.writeFileSync(reportFile, `${lines.join('\n')}\n`);
  console.log(`\nReport written to ${path.relative(root, reportFile)}`);
}

// --------------------------------------------------------------- main
if (!reportOnly) {
  await runCampaign();
}

buildReport();
