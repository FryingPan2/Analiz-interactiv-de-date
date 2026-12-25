# Architecture

Interactive Data Analysis Platform: users explore large datasets, filter and aggregate them,
chart the results, save analyses and export data. This page describes the system as built.
Decisions for the two architectural packages are in `docs/adr/`.

## 1. Overview

```
Browser                                     Server (one Node.js process)           Disk
┌──────────────────────────────┐   JSON    ┌───────────────────────────────┐      ┌──────────────┐
│ React SPA (Vite)             │ ────────▶ │ Express 5 REST API            │ ───▶ │ SQLite file  │
│  pages, charts (Recharts)    │  /api/*   │  helmet, CORS, rate limit,    │      │  users       │
│  ┌────────────────────────┐  │  cookie   │  sessions, zod validation     │      │  datasets    │
│  │ Web Worker (WRK)       │  │ ◀──────── │ Sequelize models + raw SQL    │      │  data_records│
│  │  statistics, bootstrap │  │           │  for aggregations/keyset      │      │  saved_      │
│  └────────────────────────┘  │           └───────────────────────────────┘      │   analyses   │
└──────────────────────────────┘                                                    │  sessions    │
                                                                                    └──────────────┘
```

| Layer | Technology | Code |
|---|---|---|
| Presentation | React 19, React Router 7, Recharts, Papa Parse, Vite 7 | `client/src` |
| Application | Node.js, Express 5, zod, express-session, bcrypt, helmet, pino-http | `server/src` |
| Data | SQLite through Sequelize 6 (one file, one connection) | `server/src/models`, `server/src/db` |
| Tests | Vitest, Supertest, Playwright, k6 | `server/src/tests`, `client/src/**/*.test.js`, `tests/` |

JavaScript ES modules everywhere, no TypeScript. The repository is an npm workspace with two
packages, `client` and `server`.

## 2. Server structure

| Folder | Content |
|---|---|
| `routes/auth.js` | register, login, logout, current user (rate limited) |
| `routes/datasets.js` | read side: list, records, filters, aggregations, values, worker data, CSV export, enrichment |
| `routes/datasetAdmin.js` | write side (administrator): create, load records, change state, delete; plus `GET /:id` |
| `routes/analyses.js` | saved analyses (private to their creator) |
| `routes/admin.js` | administrator check endpoint |
| `services/datasetLifecycle.js` | lifecycle rules (allowed transitions) and the per-dataset write lock |
| `services/csv.js` | CSV line writer that neutralises spreadsheet formulas |
| `services/enrichmentService.js` | simulated external service (see section 7) |
| `middleware/auth.js`, `rateLimit.js` | `requireAuth`, `requireRole`, login/register limiters |
| `db/indexes.js`, `constraints.js`, `optimization.js` | DBP indexes, migration, query-plan helpers |
| `seeders/` | `seed.js` (100,000 records), `e2e.js` and `e2eData.js` (small deterministic data for E2E) |

Request pipeline in `app.js`: helmet → CORS → JSON body (1 MB) → request log → session →
routers → 404 → central error handler (generic message for 5xx, details only in the log).

## 3. Client structure

| Folder | Content |
|---|---|
| `pages/` | Login, Datasets, Dataset explorer, Saved analyses, Benchmark (WRK) |
| `components/` | layout, route guard, pagination, aggregation panel, save form, administrator controls |
| `features/analysis/` | WRK: shared analysis core, runners (main thread / worker), responsiveness measurement |
| `workers/` | `analysisWorker.js` (WRK), `dataWorker.js` |
| `api/` | thin `fetch` wrapper and one module per resource |
| `features/auth/AuthContext.jsx` | current user, login, logout |

The explorer keeps its whole state (page, sort, filters, grouping, metric, view) in the URL, so a view
can be reloaded, shared and saved as an analysis.

## 4. Roles and authorization

| Action | Analyst | Administrator |
|---|---|---|
| Register, log in, log out | yes | yes |
| Read datasets, records, aggregations, export CSV | yes | yes |
| Create, load, change state of, delete datasets | no (403) | yes |
| Save, edit, delete own analyses | yes | yes |
| Read another user's analyses | no (404) | list `scope=all`, read, delete; cannot edit |

Rules are enforced on the server for every request (`requireAuth`, `requireRole('admin')`,
ownership checks); hiding a button is never the only protection. Details: `docs/security.md`.

## 5. Dataset lifecycle (business workflow)

```
pending ──▶ processing ──▶ ready (final)
   ▲            │
   │            └──────▶ failed
   └───── retry ────────────┘
```

- Records can be added only while a dataset is `pending`.
- A dataset needs at least one record to leave `pending` or to become `ready`.
- `recordCount` is recalculated from the real rows by the same SQL statement that changes the state.
- A `processing` dataset cannot be deleted.
- A transition is one conditional `UPDATE ... WHERE status = <expected>`, so two concurrent requests
  cannot both apply it; the loser receives 409. Writes to one dataset are also serialised inside the process
  (`withDatasetLock`).
- The rules live in `services/datasetLifecycle.js` and are tested in `datasetLifecycle.test.js` and E2E.

## 6. Architectural packages

### WRK: browser worker computation
The heavy analysis (statistics, percentiles, histogram, seeded bootstrap confidence interval over up to
100,000 values) is one pure function that runs either on the main thread or in a Web Worker. The values
come from the server as a binary `Float64Array` (`GET /api/datasets/:id/values`, 800 KB for 100,000 rows) and
are transferred to the worker without copying. The Benchmark page measures time and UI responsiveness for
both modes and checks that the results are identical. Decision: `docs/adr/ADR-001-wrk-web-worker.md`;
results: `docs/wrk-benchmark-results.md`; package page: `docs/packages/WRK.md`.

### DBP: data-intensive query optimisation
The database holds 100,000 seeded records. Five covering composite indexes serve the explorer's access
patterns, the API sorts by `<column>, id` so the index order is the final order, and pagination is offered
as offset (`page=N`) and keyset (`after=<cursor>`). Aggregations run in SQL and the browser never receives
more than one page. Decision: `docs/adr/ADR-002-dbp-query-optimization.md`; results:
`docs/dbp-optimization-results.md`; package page: `docs/packages/DBP.md`.

## 7. External integration (simulator)

`GET /api/datasets/:id/records/:recordId/enrichment?scenario=success|failure|timeout` calls a local
simulator of an external enrichment service (150 ms delay; adds a market segment and regional demand).
`success` answers 200, `failure` answers 503 (service unavailable) and `timeout` answers 504, so error handling is repeatable and free. An unknown scenario answers 400.
Code: `services/enrichmentService.js`; tests: `enrichment.test.js`, `enrichmentService.test.js`.

## 8. Cross-cutting decisions

| Topic | Decision |
|---|---|
| Authentication | server-side session in SQLite (`ida.sid`, HttpOnly, SameSite=Lax, Secure in production, 24 h), bcrypt hashes |
| Validation | zod on every body; query parameters checked against fixed lists |
| Errors | JSON `{ error, message }` (validation errors add `details`); generic message for 5xx |
| Datasets | a shared catalogue: every logged-in user can read every dataset; only analyses are private |
| CSRF | no token; relies on SameSite=Lax, JSON-only API and single-origin CORS (see `docs/security.md`) |
| SQLite | one file and one connection: simple and reproducible, but writes and reads are serialised (see `docs/capacity.md`) |
| Not chosen | TypeScript, GraphQL, a separate database server, microservices: not needed for this scope |

## 9. Running the system

Development: Vite on port 5173 proxies `/api` to Express on port 3000. Production: `npm run build` creates
static client assets and `npm start` runs the API with `NODE_ENV=production` and a mandatory `SESSION_SECRET`.
The SQLite file is `server/data/database.sqlite`. See `README.md` for commands.

## 10. Known limits

- One Node.js process and one SQLite connection limit throughput to about 40 sustained requests per second
  of the measured workload (`docs/capacity.md`).
- The Express API does not serve the built client; a reverse proxy or static host is needed in production.
- No user-management screens: administrators exist only through the seeder.
