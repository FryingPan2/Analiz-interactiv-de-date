// Saturation experiment: the request rate is raised in steps until the application can no
// longer keep up. Open model: k6 starts iterations at a fixed rate whatever the response time,
// so when the server slows down the queue grows (and `dropped_iterations` appears) instead of
// the load politely backing off, as it would with a fixed number of virtual users.
//
//   k6 run tests/load/saturation.js
//   k6 run -e STEPS=20,40,80 -e STEP_SECONDS=20 tests/load/saturation.js
//
// One iteration is one request, taken from the same weighted mix as the level tests, and every
// request carries the tag `step` (s1, s2, ...), so each step has its own latency and error figures.
import exec from 'k6/execution';
import {
  TREND_STATS,
  buildSummary,
  makeRandom,
  observedOperations,
  pickOperation,
  prepare,
  runOperation,
  useSharedSession,
} from './common.js';
import { OBJECTIVES, SATURATION } from './profile.js';

const smoke = __ENV.SMOKE === '1';

const steps = (__ENV.STEPS || (smoke ? '5,10' : SATURATION.defaultSteps.join(',')))
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => value > 0);
const stepSeconds = Number(__ENV.STEP_SECONDS || (smoke ? 6 : SATURATION.defaultStepSeconds));

const stages = steps.flatMap((rate) => [
  { target: rate, duration: '2s' }, // short ramp to the new rate
  { target: rate, duration: `${stepSeconds - 2}s` },
]);

// Each step is reported separately. The thresholds are written so that they always pass:
// their only purpose is to make k6 keep the per-step numbers in the summary.
const stepThresholds = { ...observedOperations() };

steps.forEach((rate, index) => {
  stepThresholds[`http_req_duration{step:s${index + 1}}`] = ['max>=0'];
  stepThresholds[`http_reqs{step:s${index + 1}}`] = ['count>=0'];
  stepThresholds[`http_req_failed{step:s${index + 1}}`] = ['rate<=1'];
});

export const options = {
  scenarios: {
    saturation: {
      executor: 'ramping-arrival-rate',
      startRate: steps[0],
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: Number(__ENV.MAX_VUS || 600),
      stages,
      gracefulStop: '15s',
    },
  },
  thresholds: stepThresholds,
  summaryTrendStats: TREND_STATS,
};

export function setup() {
  return prepare();
}

export default function (data) {
  // k6 empties the cookie jar of a VU after every iteration, so the shared session is set each time.
  useSharedSession(data);

  const elapsedMs = exec.instance.currentTestRunDuration;
  const stepIndex = Math.min(steps.length - 1, Math.floor(elapsedMs / (stepSeconds * 1000)));
  const random = makeRandom(exec.scenario.iterationInTest * 2654435761 + 1);

  runOperation(pickOperation(random), data, random, { step: `s${stepIndex + 1}` });
}

export function handleSummary(data) {
  const text = buildSummary(data, `Saturation: steps ${steps.join(', ')} req/s, ${stepSeconds}s each`);

  // The per-step numbers are in the JSON file; the objectives are repeated here for the reader.
  text.stdout += `Objectives: errors < ${OBJECTIVES.maxErrorRate * 100} %.\n`;

  return text;
}
