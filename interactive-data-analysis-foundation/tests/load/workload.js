// Load test with three levels of concurrent users (5, 25 and 50 virtual users).
//
//   k6 run -e LEVEL=low tests/load/workload.js        (also: medium, high)
//
// Normally started through `npm run load`, which starts the server, runs the three levels,
// records server resource use and writes docs/load-test-output.md.
//
// One iteration is one user session: log in, list the datasets, load the filters and the first
// page of records, then repeat five operations picked by weight (profile.js), with think time between them.
import { sleep } from 'k6';
import {
  TREND_STATS,
  buildSummary,
  get,
  login,
  makeRandom,
  operationThresholds,
  pickOperation,
  prepare,
  runOperation,
} from './common.js';
import { LEVELS, SESSION } from './profile.js';

const levelName = __ENV.LEVEL || 'low';
const level = LEVELS[levelName];

if (!level) {
  throw new Error(`Unknown LEVEL "${levelName}". Use one of: ${Object.keys(LEVELS).join(', ')}.`);
}

const smoke = __ENV.SMOKE === '1';

export const options = {
  scenarios: {
    [levelName]: {
      executor: 'constant-vus',
      vus: level.vus,
      duration: smoke ? '10s' : level.duration,
      gracefulStop: '15s',
    },
  },
  thresholds: operationThresholds(),
  summaryTrendStats: TREND_STATS,
};

export function setup() {
  return prepare();
}

function think(random) {
  sleep(SESSION.thinkSecondsMin + random() * (SESSION.thinkSecondsMax - SESSION.thinkSecondsMin));
}

export default function (data) {
  const random = makeRandom(__VU * 100003 + __ITER * 7919 + 1);

  if (__ITER === 0) {
    sleep(random() * SESSION.firstStartSpreadSeconds);
  }

  if (!login()) {
    sleep(1);
    return;
  }

  get('/api/datasets', 'datasets_list');
  get(`/api/datasets/${data.datasetId}/filters`, 'filters');
  get(`/api/datasets/${data.datasetId}/records?page=1&limit=25`, 'records_page');
  think(random);

  for (let step = 0; step < SESSION.operations; step += 1) {
    runOperation(pickOperation(random), data, random);
    think(random);
  }
}

export function handleSummary(data) {
  return buildSummary(data, `${level.label} level: ${level.vus} virtual users, ${smoke ? '10s (smoke)' : level.duration}`);
}
