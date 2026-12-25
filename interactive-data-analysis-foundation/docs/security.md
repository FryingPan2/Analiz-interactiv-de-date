# Security

This page documents the security decisions of the application and how each one is verified.
The tests are listed in `docs/testing.md`.

## Authentication and sessions

- Passwords are hashed with bcrypt (cost 12 for registration) and never returned by the API.
- Login uses a server-side session stored in SQLite (`connect-session-sequelize`). The cookie `ida.sid` is
  `HttpOnly`, `SameSite=Lax`, `Secure` in production, and expires after 24 hours.
- The session is regenerated at login (prevents session fixation) and destroyed at logout.
- Unknown user and wrong password give the same answer, so the login does not reveal which usernames exist.
- Failed logins are rate limited per address: 20 in 15 minutes (`LOGIN_RATE_LIMIT_MAX`); successful logins
  do not count. Registrations are limited to 30 per hour (`REGISTER_RATE_LIMIT_MAX`). The limiters are
  switched off only under `NODE_ENV=test`.
- In production the server refuses to start without `SESSION_SECRET`.

## Authorization

- Every endpoint except register, login and health requires a session (`requireAuth`).
- Roles are `analyst` and `admin`; the role is set by the server (registration always creates an analyst).
- Object-level rules: saved analyses belong to their creator. Another analyst receives 404 (not 403, so
  the existence of the object is not revealed); an administrator can list (`scope=all`) and delete any
  analysis but cannot edit someone else's.
- Dataset writes (create, load records, change state, delete) need the administrator role; analysts get 403 and
  unknown fields such as `status` or `createdBy` in these bodies are rejected (`datasetLifecycle.test.js`).
- Datasets are a **shared catalogue**: every logged-in user can read every dataset. This is a documented
  decision: the datasets are reference data shared by the whole team, and the analysts' own work is kept
  in saved analyses, which are private.
- The interface hides what a user cannot do, but the server enforces every rule on its own.

## Input validation and queries

- Request bodies are validated with zod; unknown configuration keys are rejected.
- Query parameters are validated: sort fields and group-by values come from fixed lists, identifiers must be
  safe positive integers, repeated or non-text parameters are refused.
- All database access goes through Sequelize with bound parameters. The one place with a raw comparison
  (keyset cursor) only accepts a value that matches the type of the sort field and escapes it.
- Unique and foreign-key constraints are enforced by the database, not only by the interface.
- CSV exports prefix cells that start with `=`, `+`, `-` or `@` so spreadsheet programs do not run them as formulas.

## HTTP

- `helmet` sets the security headers (Content-Security-Policy, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options`, HSTS, …); `X-Powered-By` is removed.
- CORS allows only the configured client origin (`CLIENT_ORIGIN`) and credentials; no wildcard.
- JSON bodies are limited to 1 MB.

## Error handling

All errors return `{ "error": ..., "message": ... }`. Client errors (4xx) explain what is wrong; server errors
(5xx) return a fixed generic message and the cause is written to the server log only. No stack traces or
SQL text reach the client (tested).

## Known limitations

- **CSRF**: there is no CSRF token. Protection relies on `SameSite=Lax` cookies, a JSON-only API
  (a cross-site form cannot send `application/json`) and a CORS policy limited to one origin. A token would be
  the next step if the API ever accepted form posts or was served on a different site.
- Sessions live in the same SQLite file as the data, which is fine for one server but would need a shared store
  for several servers.
- No account lockout or e-mail verification; only the per-address rate limit.
- No automated scanner (OWASP ZAP) was run; the tests are manual-authorization tests written by the team.
- The `/api/health` endpoint is public by design.
