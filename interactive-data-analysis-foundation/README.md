# Interactive Data Analysis Platform

A JavaScript full-stack application for dataset discovery, server-side filtering,
aggregation, charting, saved analyses, and exports.

## Technology foundation

- Node.js LTS, Express, Sequelize, SQLite
- React, Vite, React Router
- Recharts, Papa Parse, native Web Workers
- Vitest, Supertest, Playwright, k6
- ESLint, Prettier, Faker

## Prerequisites

Install a currently supported Node.js LTS release and Git.

## Setup

1. Copy `.env.example` to `.env` and replace `SESSION_SECRET` with a long random value.
2. Install dependencies: `npm install`
3. Start development servers: `npm run dev`
4. Frontend: http://localhost:5173
5. API base: http://localhost:3000/api

The initial scaffold intentionally contains no application implementation yet.
Add the server, client, schema, seed, tests, and documentation incrementally.

## Useful scripts

- `npm run dev` — frontend and backend development servers
- `npm run build` — production frontend build
- `npm test` — backend and client unit and integration tests
- `npm run test:e2e` — Playwright end-to-end tests (first time: `npx playwright install chromium`;
  uses its own ports and database, see `docs/testing.md`)
- `npm run coverage` — backend coverage (fails below 70 % statements / 60 % branches)
- `npm run bench:dbp` — DBP query benchmark
- `npm run load` — k6 load test: three levels and the saturation experiment (needs k6; `npm run load:smoke` is a 2-minute check)
- `npm run lint` — lint JavaScript
- `npm run format` — format files

## Security notes

Never commit `.env`. Use HttpOnly session cookies, secure cookies in production,
SameSite settings, CSRF protection for state-changing requests, server-side
authorization, parameterized/ORM queries, and generic production error responses.
Do not expose password hashes, session identifiers, or internal stack traces.

## Suggested initial domain model

- User: role, email, passwordHash
- Dataset: owner/creator, name, description, schema metadata
- DataRecord: datasetId, recordedAt, category, region, value, quantity
- SavedAnalysis: ownerId, datasetId, configuration, title
- Session: managed by the session store

Choose and document the final schema before implementing migrations/seeding.
