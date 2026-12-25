# Testing strategy

The project is tested on four levels. Every level runs from the repository root.

| Level | Tool | Command | What it proves |
|---|---|---|---|
| Unit | Vitest | `npm test` | Pure logic: CSV escaping, aggregation maths, formatters, the analysis core of the Web Worker, cursor handling |
| Backend integration | Vitest + Supertest | `npm test` | The real Express app with a real (separate) SQLite database: authentication, authorization, validation, persistence, invariants |
| Coverage | Vitest + V8 | `npm run coverage` | Statement and branch coverage of the backend, with thresholds |
| End-to-end | Playwright | `npm run test:e2e` | The complete application in a real browser: login, exploration, charts, saved analyses, CSV export, permissions |
| Load and capacity | k6 | `npm run load` | Latency, throughput and errors at 5, 25 and 50 virtual users, and the point where the application saturates |

The load test is described below and its results in `docs/capacity.md`; the WRK and DBP experiments are described in
`docs/packages/WRK.md`, `docs/packages/DBP.md` and their result files.

## Running the tests

```text
npm test                  # backend and client unit/integration tests
npm run coverage          # backend coverage; fails below 70 % statements / 60 % branches
npm run lint              # static analysis
npm run test:e2e          # end-to-end tests (first time: npx playwright install chromium)
```

If a browser cannot be downloaded, the tests also run with an installed Google Chrome:
`PW_CHANNEL=chrome npm run test:e2e` (on Windows PowerShell: `$env:PW_CHANNEL="chrome"; npm run test:e2e`).

The end-to-end command starts its own API (port 3100) and web server (port 5183) with a separate
database `server/data/e2e-database.sqlite`, which is deleted and recreated on every run. It never
touches the development database and does not need `npm run dev` to be running. The seeder refuses
to run unless `DATABASE_FILE` contains `e2e`.

## Load tests

Tool: [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) (Windows: `winget install k6`, then open a new terminal).
Close `npm run dev` and other heavy programs first, keep the laptop plugged in, and do not use the computer
during the run; the load generator and the server share the same CPU.

```text
npm run load:smoke        # about 2 minutes: every script for a few seconds, to check that it all works
npm run load              # about 13 minutes: three levels and the saturation experiment
node tests/load/run.js --only=high          # only some runs (low, medium, high, saturation)
node tests/load/run.js --report-only        # rebuild the report from the saved results
```

`npm run load` starts its own server on port 3200 with a monitor inside the process (CPU, memory,
event-loop delay, one sample per second), runs k6 for each scenario and writes `docs/load-test-output.md`;
raw results stay in `tests/load/results/`. It uses the seeded development database and only reads data
(plus one extra user, `load_test_user`, created on first run).

| File | Purpose |
|---|---|
| `tests/load/profile.js` | Levels, objectives, operation weights (one place, read by k6 and by the runner) |
| `tests/load/common.js` | Requests, the weighted operations, thresholds, summary |
| `tests/load/workload.js` | The three levels: 5 virtual users for 1 min, 25 for 2 min, 50 for 3 min; one iteration is one user session (log in, list, filter, page, statistics, with think time) |
| `tests/load/saturation.js` | Saturation: the request rate is raised in steps (20, 40, 80, 160, 240, 320, 480, 640 requests per second, 30 s each) in an open model, so the queue grows when the server cannot keep up |
| `tests/load/monitor-preload.js` | Resource sampler loaded into the server process |
| `tests/load/run.js` | Runs everything and generates the report |

The objectives are stated by the team (the topic sheet gives none): error rate below 1 %, p95 below 500 ms
for listing, filtering and paging, 1,000 ms for aggregations and 1,500 ms for login.

## Test databases

- Backend tests use `server/data/test-database.sqlite` (selected by `NODE_ENV=test`), recreated by
  each test file with `sequelize.sync({ force: true })`. Test files run one after another because they share it.
- End-to-end tests use `server/data/e2e-database.sqlite` with 237 deterministic records, three users
  (administrator, analyst, a second analyst) and one dataset. The expected on-screen numbers are
  computed in the tests from the same generator, not typed in by hand.

## What is covered

### Business rules and invariants

- A user cannot have two saved analyses with the same name. This is enforced by a unique index
  `(createdBy, name)` in the database, and the API turns the violation into 409 (`analyses.test.js`, E2E).
- Saved analyses are private: another analyst gets 404, an administrator can list and delete any
  analysis but not edit it, an analyst asking for `scope=all` gets 403 (`analyses.test.js`, E2E).
- Saved configurations are validated strictly (unknown keys, wrong types, invalid filters are rejected).
- Pagination returns every record exactly once and in a stable order, for every sort field and
  direction, with offset and with cursor, even with many equal values (`pagination.test.js`).
- CSV export neutralises spreadsheet formulas and streams large datasets in batches (`csv*.test.js`).
- The index migration replaces the old indexes and is repeatable (`indexMigration.test.js`).
- Dataset lifecycle (`datasetLifecycle.test.js`, E2E): `pending → processing → ready | failed`, `failed → pending`,
  `ready` is terminal. The server refuses illegal transitions (409 with the allowed ones), processing an empty
  dataset, adding records outside `pending`, and deleting a dataset that is `processing`. `recordCount` is taken
  from the real rows when a dataset becomes ready. Two concurrent identical transitions: exactly one succeeds.
  Only administrators may write (analysts get 403), and unknown fields such as `status` or `createdBy` in the
  create request are rejected (mass assignment).

### Authentication, authorization and security (`auth*.test.js`, `security.test.js`, `rateLimit.test.js`)

See `docs/security.md` for the policy. The tests check that:

- all 16 protected endpoints answer 401 without a session, and a forged cookie is refused;
- the administrator endpoint answers 403 to an analyst;
- a client cannot choose its own role at registration (mass assignment);
- passwords are stored as bcrypt hashes and never appear in any response;
- unknown user and wrong password produce the same answer;
- the session cookie is HttpOnly and SameSite=Lax, the session id changes at login, logout invalidates the
  session even if the old cookie is replayed, and a session of a deleted user is refused;
- security headers are present, `X-Powered-By` is absent, CORS never allows a foreign origin;
- malformed JSON gives a clean 400, a body above 1 MB gives 413;
- SQL fragments in filters, sort fields, cursors and login fields are treated as data or refused;
- script text saved by a user is returned as JSON with `nosniff`;
- an unknown dataset gives 404 on every dataset endpoint;
- a database failure on any endpoint gives a generic 500 without the cause;
- failed logins are rate limited (the limiter itself is tested on a small app, because it is switched
  off under `NODE_ENV=test` so that the other tests can log in many times).

### End-to-end workflows (`tests/e2e`)

| File | Scenarios |
|---|---|
| `auth.spec.js` | anonymous visitor redirected to login; wrong password; login, user badge and logout; after logout the next login starts on the datasets page, not on the page that was left; session survives reload; registration and duplicate username |
| `analysis-workflow.spec.js` | dataset list; server-side paging; sorting and filtering; aggregation tiles, chart and table match the data; save, reopen (configuration restored) and delete an analysis, duplicate name refused; CSV export content |
| `dataset-lifecycle.spec.js` | administrator creates a dataset, an empty one cannot be processed, loads sample records, processes it, cannot delete it while processing, marks it ready and explores it; an analyst sees no controls and the API refuses; administrator deletes it |
| `permissions.spec.js` | another analyst's analysis invisible to an analyst (UI and API), "all users" option only for the administrator, administrator deletes it; API without a session refused |

## Coverage

Command: `npm run coverage` (V8 provider, text and HTML report in `server/coverage/`). The run fails
if statements fall below 70 % or branches below 60 %.

| Metric | Result | Required |
|---|---:|---:|
| Statements | 96.1 % | 70 % |
| Branches | 93.0 % | 60 % |
| Functions | 97.4 % | — |
| Lines | 96.2 % | — |

Test count at the time of writing: 214 backend tests in 15 files and 54 client tests in 10 files, plus 15 end-to-end tests.

### Exclusions (deliberate)

| File | Reason |
|---|---|
| `src/seeders/**` | Data generation tools; their output is verified through the tests that use the data |
| `src/benchmarks/**` | The DBP benchmark; a measurement tool, run by hand, not request-handling code |
| `src/server.js` | Process entry point that starts the listener; everything it calls is covered |
| `*.test.js` | Tests themselves |

### Gap analysis

The remaining uncovered code is small and low risk:

- `app.js`: the production check that refuses to start without `SESSION_SECRET`, and the branch of the
  error handler for responses that have already started. Both need a separate process or a hand-built
  response to trigger.
- `db.js`: the two environment branches (`NODE_ENV=test`, `DATABASE_FILE`) that only one of them can be
  active in a given run.
- A few validation branches in `datasets.js` for query parameters that arrive as arrays or objects
  (several are covered; the rest return the same 400).
- `enrichmentService.js`: the fallback values (`Other`, `Unknown`) for a category or region the simulator does not know.

Not covered by automated tests at all:

- Layout and visual quality; the charts were checked by looking at screenshots, and the tests check that
  bars are drawn, not how they look.
- Browsers other than Chromium (the Web Worker benchmark was run by hand in Firefox and Chrome).
- Accessibility beyond the roles and labels the tests rely on.
- The client React components have no unit tests; they are exercised through the end-to-end tests.
- Load behaviour (see `docs/capacity.md`).
