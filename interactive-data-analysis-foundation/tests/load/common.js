// Shared k6 code: requests, workload operations, thresholds and the summary.
import http from 'k6/http';
import { check } from 'k6';
import {
  OBJECTIVES,
  OPERATIONS,
  WEIGHTS,
  p95Objective,
} from './profile.js';

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3200';

const CREDENTIALS = {
  username: __ENV.LOAD_USER || 'load_test_user',
  email: `${__ENV.LOAD_USER || 'load_test_user'}@example.com`,
  password: __ENV.LOAD_PASSWORD || 'LoadTestPass123!',
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const TREND_STATS = ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'];

// --------------------------------------------------------------- randomness
// Deterministic pseudo-random numbers (mulberry32): the same VU and iteration make the same choices.
export function makeRandom(seed) {
  let state = seed >>> 0;

  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --------------------------------------------------------------- requests
export function get(path, op, extraTags = {}) {
  const response = http.get(`${BASE_URL}${path}`, { tags: { op, ...extraTags } });

  check(response, { [`${op} answers 200`]: (r) => r.status === 200 }, { op });

  return response;
}

export function login(extraTags = {}) {
  const response = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ username: CREDENTIALS.username, password: CREDENTIALS.password }),
    { headers: JSON_HEADERS, tags: { op: 'login', ...extraTags } }
  );

  return check(response, { 'login answers 200': (r) => r.status === 200 }, { op: 'login' });
}

// Runs once before the test: makes sure the load-test user exists, logs in, and
// reads what the workload needs (largest dataset, categories, regions).
export function prepare() {
  const tolerated = http.expectedStatuses(200, 201, 401, 409);
  const params = { headers: JSON_HEADERS, tags: { op: 'setup' }, responseCallback: tolerated };

  const credentials = JSON.stringify({ username: CREDENTIALS.username, password: CREDENTIALS.password });
  let response = http.post(`${BASE_URL}/api/auth/login`, credentials, params);

  if (response.status === 401) {
    http.post(`${BASE_URL}/api/auth/register`, JSON.stringify(CREDENTIALS), params);
    response = http.post(`${BASE_URL}/api/auth/login`, credentials, params);
  }

  if (response.status !== 200) {
    throw new Error(`Setup could not log in as ${CREDENTIALS.username}: HTTP ${response.status} ${response.body}`);
  }

  const cookies = response.cookies['ida.sid'];
  const sessionCookie = cookies && cookies.length > 0 ? cookies[0].value : null;

  const datasets = http.get(`${BASE_URL}/api/datasets`, { tags: { op: 'setup' } }).json('datasets');
  const dataset = datasets.slice().sort((a, b) => b.recordCount - a.recordCount)[0];
  const filters = http.get(`${BASE_URL}/api/datasets/${dataset.id}/filters`, { tags: { op: 'setup' } }).json();

  return {
    datasetId: dataset.id,
    recordCount: dataset.recordCount,
    categories: filters.categories,
    regions: filters.regions,
    sessionCookie,
  };
}

// Lets a VU use the session created in setup() (used by the saturation test, where
// logging in on every new VU would add bcrypt work that is not part of the question being asked).
export function useSharedSession(data) {
  http.cookieJar().set(BASE_URL, 'ida.sid', data.sessionCookie);
}

// --------------------------------------------------------------- operations
function pickFrom(list, random) {
  return list[Math.floor(random() * list.length)];
}

export const OPERATION_RUNNERS = {
  datasets_list() {
    get('/api/datasets', 'datasets_list', this.tags);
  },

  records_page(data, random) {
    const page = 1 + Math.floor(random() * 40);
    get(`/api/datasets/${data.datasetId}/records?page=${page}&limit=25`, 'records_page', this.tags);
  },

  records_filtered(data, random) {
    const category = pickFrom(data.categories, random);

    if (random() < 0.5) {
      const region = pickFrom(data.regions, random);
      get(
        `/api/datasets/${data.datasetId}/records?category=${category}&region=${region}&sortBy=value&sortOrder=DESC&limit=25`,
        'records_filtered',
        this.tags
      );
    } else {
      get(`/api/datasets/${data.datasetId}/records?category=${category}&limit=25`, 'records_filtered', this.tags);
    }
  },

  records_deep_page(data, random) {
    const pages = Math.max(1, Math.floor(data.recordCount / 25));
    const page = 1 + Math.floor(random() * pages);
    get(
      `/api/datasets/${data.datasetId}/records?page=${page}&limit=25&sortBy=value&sortOrder=DESC`,
      'records_deep_page',
      this.tags
    );
  },

  records_cursor(data) {
    let after = '';

    for (let pageNumber = 0; pageNumber < 3; pageNumber += 1) {
      const response = get(
        `/api/datasets/${data.datasetId}/records?sortBy=value&sortOrder=DESC&limit=25${after}`,
        'records_cursor',
        this.tags
      );
      const next = response.status === 200 ? response.json('nextCursor') : null;

      if (!next) {
        return;
      }

      after = `&after=${next}`;
    }
  },

  aggregations(data, random) {
    const groupBy = pickFrom(['category', 'region', 'month'], random);
    const filter = random() < 0.5 ? `&category=${pickFrom(data.categories, random)}` : '';
    get(`/api/datasets/${data.datasetId}/aggregations?groupBy=${groupBy}${filter}`, 'aggregations', this.tags);
  },
};

export function pickOperation(random) {
  const names = Object.keys(WEIGHTS);
  const total = names.reduce((sum, name) => sum + WEIGHTS[name], 0);
  let ticket = random() * total;

  for (const name of names) {
    ticket -= WEIGHTS[name];
    if (ticket < 0) {
      return name;
    }
  }

  return names[0];
}

export function runOperation(name, data, random, tags = {}) {
  OPERATION_RUNNERS[name].call({ tags }, data, random);
}

// --------------------------------------------------------------- thresholds
// Threshold on a tagged metric is also the way to make k6 report that metric in the summary,
// so each operation gets one real objective (p95) and two "always true" entries that only
// make its request count and error rate appear.
export function operationThresholds(extra = {}) {
  const thresholds = {
    http_req_failed: [`rate<${OBJECTIVES.maxErrorRate}`],
    ...extra,
  };

  for (const operation of OPERATIONS) {
    thresholds[`http_req_duration{op:${operation}}`] = [`p(95)<${p95Objective(operation)}`];
    thresholds[`http_reqs{op:${operation}}`] = ['count>=0'];
    thresholds[`http_req_failed{op:${operation}}`] = ['rate<=1'];
  }

  return thresholds;
}

// Same metrics, but only to be reported (the saturation test is expected to exceed the objectives).
export function observedOperations() {
  const thresholds = {};

  for (const operation of OPERATIONS) {
    thresholds[`http_req_duration{op:${operation}}`] = ['max>=0'];
    thresholds[`http_reqs{op:${operation}}`] = ['count>=0'];
    thresholds[`http_req_failed{op:${operation}}`] = ['rate<=1'];
  }

  return thresholds;
}

// --------------------------------------------------------------- summary
function metricValues(data, name) {
  const metric = data.metrics[name];
  return metric ? metric.values : null;
}

function milliseconds(value) {
  return value === undefined || value === null ? '   n/a' : value.toFixed(1).padStart(7);
}

function textReport(data, label) {
  const lines = [];
  const duration = metricValues(data, 'http_req_duration');
  const requests = metricValues(data, 'http_reqs');
  const failed = metricValues(data, 'http_req_failed');

  lines.push('');
  lines.push(`=== ${label} ===`);
  lines.push(
    `requests: ${requests ? requests.count : 0}  throughput: ${requests ? requests.rate.toFixed(1) : 0} req/s  ` +
      `errors: ${failed ? (failed.rate * 100).toFixed(2) : 'n/a'} %`
  );
  lines.push(
    `all requests (ms): p50 ${duration ? duration.med.toFixed(1) : 'n/a'}  ` +
      `p95 ${duration ? duration['p(95)'].toFixed(1) : 'n/a'}  max ${duration ? duration.max.toFixed(1) : 'n/a'}`
  );
  lines.push('');
  lines.push('operation              count    p50 ms    p95 ms    max ms   errors %   objective p95');

  for (const operation of OPERATIONS) {
    const trend = metricValues(data, `http_req_duration{op:${operation}}`);
    const count = metricValues(data, `http_reqs{op:${operation}}`);
    const errors = metricValues(data, `http_req_failed{op:${operation}}`);

    if (!trend || !count || count.count === 0) {
      continue;
    }

    lines.push(
      `${operation.padEnd(20)} ${String(count.count).padStart(7)} ${milliseconds(trend.med)}   ${milliseconds(trend['p(95)'])}` +
        `   ${milliseconds(trend.max)}   ${errors ? (errors.rate * 100).toFixed(2).padStart(7) : '    n/a'}   ` +
        `${String(p95Objective(operation)).padStart(7)}`
    );
  }

  lines.push('');
  return lines.join('\n');
}

// Writes the numbers to SUMMARY_FILE (read by tests/load/run.js) and prints a short table.
export function buildSummary(data, label) {
  const exported = {
    label,
    testRunDurationMs: data.state ? data.state.testRunDurationMs : null,
    metrics: {},
  };

  for (const [name, metric] of Object.entries(data.metrics)) {
    exported.metrics[name] = metric.values;
  }

  const outputs = { stdout: textReport(data, label) };

  if (__ENV.SUMMARY_FILE) {
    outputs[__ENV.SUMMARY_FILE] = JSON.stringify(exported, null, 2);
  }

  return outputs;
}
