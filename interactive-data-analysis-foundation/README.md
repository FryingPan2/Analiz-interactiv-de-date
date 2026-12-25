# Interactive Data Analysis Platform

A JavaScript full-stack application (Web Technologies project, topic 8) for exploring large datasets:
server-side filtering, sorting and pagination, aggregations and charts, saved analyses, CSV export,
a Web Worker computation lab (package **WRK**) and a database tuned for 100,000 rows (package **DBP**).

## Technology

Node.js, Express 5, Sequelize 6, SQLite, zod · React 19, Vite 7, React Router 7, Recharts, Papa Parse, Web Workers ·
Vitest, Supertest, Playwright, k6 · ESLint, Prettier.

## Requirements

Node.js LTS (tested with v24) and Git. For the load test also [k6](https://k6.io/). For the E2E tests a
browser: `npx playwright install chromium`.

## Setup

```bash
cp .env.example .env        # then set SESSION_SECRET to a long random value
npm install
npm run seed --workspace server   # 100,000 records, indexes, and the administrator account
npm run dev                       # API on :3000, web on :5173
```

Open http://localhost:5173.

| Account | Password | Role |
|---|---|---|
| `seed_admin` | `SeedAdmin123!` | administrator (created by the seeder, change it outside demos) |
| any new account from the Register page | your choice | analyst |

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | API and web development servers |
| `npm run build` / `npm start` | production build of the client / run the API (needs `SESSION_SECRET` and `NODE_ENV=production`) |
| `npm test` | backend and client unit and integration tests |
| `npm run coverage` | backend coverage, fails below 70 % statements / 60 % branches |
| `npm run test:e2e` | Playwright end-to-end tests with their own ports and database |
| `npm run bench:dbp` | DBP query benchmark, writes `docs/dbp-benchmark-output.md` |
| `npm run load` / `npm run load:smoke` | k6 load test: three levels and saturation (about 13 min) / quick check |
| `npm run lint`, `npm run format` | ESLint, Prettier |

## What the application does

- **Datasets:** a shared catalogue. Administrators create a dataset, load records, move it through
  `pending → processing → ready | failed`, and delete it; the server enforces the rules.
- **Explorer:** server-side paging (offset or keyset), sorting, category and region filters, CSV export.
- **Aggregations and charts:** grouped by category, region or month; count, total, average, minimum, maximum.
- **Saved analyses:** private to their creator; administrators can list and delete everyone's.
- **WRK lab:** the same heavy computation on the main thread and in a Web Worker, with timing and
  responsiveness measurements (page "Benchmark").
- **Simulated external service:** record enrichment with success, failure and timeout scenarios.

## Documentation

| Document | Content |
|---|---|
| [docs/requirements.md](docs/requirements.md) | requirements and implementation status |
| [docs/architecture.md](docs/architecture.md) | architecture, roles, lifecycle, packages |
| [docs/api-design.md](docs/api-design.md), [docs/database-design.md](docs/database-design.md) | API and schema |
| [docs/adr/](docs/adr/) | ADR-001 (WRK), ADR-002 (DBP) |
| [docs/packages/](docs/packages/) | WRK and DBP package pages |
| [docs/testing.md](docs/testing.md) | test strategy, coverage, gaps |
| [docs/security.md](docs/security.md) | security decisions and limits |
| [docs/workload-design.md](docs/workload-design.md), [docs/load-test-output.md](docs/load-test-output.md), [docs/capacity.md](docs/capacity.md) | load model, results, capacity estimate |
| [docs/wrk-benchmark-results.md](docs/wrk-benchmark-results.md), [docs/dbp-optimization-results.md](docs/dbp-optimization-results.md) | package measurements |
| [docs/ai-usage.md](docs/ai-usage.md) | AI tools and engineering cases |
| [docs/demo.md](docs/demo.md) | demonstration script, final checklist, expected questions |

## Security notes

Never commit `.env`. Sessions use HttpOnly cookies (`Secure` in production), passwords are hashed with bcrypt,
inputs are validated with zod, queries are parameterised, and 5xx responses never reveal internals.
Known limits (no CSRF token, no account lockout) are in [docs/security.md](docs/security.md).
