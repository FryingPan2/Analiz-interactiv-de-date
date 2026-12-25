# Demonstration guide

A 10-12 minute walk through the application, followed by the reproducible checks. Each step names the
requirement it demonstrates.

## 1. Preparation (once, before the demo)

```bash
npm install
npm run seed --workspace server     # 100,000 records, indexes, administrator account (a few seconds)
npm run dev                         # http://localhost:5173
```

Accounts: `seed_admin` / `SeedAdmin123!` (administrator). Create an analyst by registering on the login page.
Use Chrome for the WRK part (Firefox does not report long tasks, see `docs/wrk-benchmark-results.md`) and keep the
laptop plugged in. Have two browser windows ready (or one normal and one private) for the two roles.

## 2. Script

| # | Show | Say | Requirement |
|---|---|---|---|
| 1 | Log in as `seed_admin`; the badge shows `admin` | Roles are decided by the server. Registration always creates an analyst. | FR-01 |
| 2 | **Datasets**: create "Demo", add 1000 sample records, press Start processing, try Delete (refused), Mark ready | A state machine with rules on the server: an empty dataset cannot be processed, records only while pending, no delete while processing, ready is final. Two concurrent transitions: exactly one wins (tested). | FR-02, multi-state workflow |
| 3 | Open "Generated Test Dataset" (100,000 rows): page, sort by value, filter category + region | Paging, sorting and filtering happen in SQLite; the browser receives one page. Sorting by `<column>, id` makes the order total, so no row is repeated or lost. | FR-03, DBP |
| 4 | Aggregation panel: group by month, metric average, switch chart and table, export CSV | Aggregations are computed in SQL over index entries only (covering indexes). | FR-04 |
| 5 | Type a name, press Save analysis; open **Saved analyses**, reopen it (filters come back) | The configuration lives in the URL and is validated strictly on the server. Names are unique per user, enforced by a database index. | FR-07 |
| 6 | Second window, analyst account: sees no admin controls and not the administrator's analyses; in the console `fetch('/api/datasets',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{"name":"x"}'}).then(r=>r.status)` prints 403 | The interface hides, the server refuses. Another user's analysis answers 404, not 403, so its existence is not revealed. | FR-01, security |
| 7 | **WRK benchmark** page: watch the live indicator; press Run on main thread (the indicator freezes), then Run in Web Worker (it keeps moving); open the full benchmark table | Same pure function in both places, seeded random generator, results compared for equality. Values arrive as a binary `Float64Array` and are transferred to the worker without copying. | WRK, ADR-001 |
| 8 | Show `docs/dbp-optimization-results.md` and the query plans in `docs/dbp-benchmark-output.md`: without an index the queries scan all rows (about 20 ms), with the covering indexes they are `SEARCH ... USING INDEX` (0.2-0.3 ms) | Five covering composite indexes chosen from the actual queries; offset versus keyset pagination; deep pages stay constant cost with a cursor. | DBP, ADR-002 |
| 9 | In the browser console (logged in): `for (const s of ['success','failure','timeout']) { const r = await fetch(`/api/datasets/1/records/1/enrichment?scenario=${s}`,{credentials:'include'}); console.log(s, r.status, await r.json()); }` shows 200, 503 and 504 | A local simulator of an external service with a 150 ms delay and two controlled failure modes; the API maps them to distinct errors (503 unavailable, 504 timeout), not to a generic 500. An unknown scenario gives 400, an unknown record 404. | FR-08 |
| 10 | Terminal: `npm run coverage` (or show the last report), `npm run test:e2e` | 214 backend tests at 96 % statements / 93 % branches, 54 client tests, 15 end-to-end tests; gaps listed in `docs/testing.md`. | Testing |
| 11 | Show `docs/capacity.md` | Sustainable about 40 req/s, ceiling about 80 req/s, bottleneck: one Node process and one SQLite connection; the session refresh costs about 2.5 ms per request. | Load, capacity |

The enrichment simulator has no screen of its own; it is shown through the API.

## 3. Final checklist before delivery

Run these on the machine that will present, from a fresh clone if possible.

- [ ] `git status` is clean and the latest commit is on GitHub; `.env` is not committed, `.env.example` has no real secret
- [ ] `npm ci`, then `npm run seed --workspace server`
- [ ] `npm run lint` finds nothing
- [ ] `npm test` passes (214 backend, 54 client)
- [ ] `npm run coverage` reports at least 70 % statements and 60 % branches
- [ ] `npm run test:e2e` passes (15 tests; first time `npx playwright install chromium`)
- [ ] `npm run build` succeeds
- [ ] `npm run bench:dbp` and the WRK benchmark were run on this machine and the result files are committed
- [ ] `docs/load-test-output.md` and `docs/capacity.md` match the last campaign
- [ ] Every document in the README table opens and none says "TODO"
- [ ] The colleague's case is filled in `docs/ai-usage.md`, section 6

## 4. Questions to be ready for

- **Why does Web Worker not make the computation faster?** It does not: total time is the same or slightly higher (copy and
  messages). What improves is that the main thread stays free, so the page keeps responding (`docs/wrk-benchmark-results.md`).
- **Why keyset pagination if offset exists?** Offset cost grows with the page number; the cursor continues from the last row
  at constant cost but cannot jump to page N. Both are offered.
- **Why composite indexes ending in `id, value`?** `id` is the tie-breaker of the sort order and `value` lets sums and
  averages be answered from the index alone.
- **Why 404 for another user's analysis?** So the existence of the object is not revealed.
- **How do you prevent two admins from corrupting a dataset state?** A conditional `UPDATE ... WHERE status = <expected>`
  checked in one statement, plus a per-dataset lock in the process.
- **What limits capacity?** The single Node.js thread (95 % of one core while the machine is 12 % busy) and the single
  SQLite connection; more cores would need several processes and a server database.
- **What did the AI get wrong?** See `docs/ai-usage.md`, sections 4 and 5.
- **No CSRF token?** `SameSite=Lax`, JSON-only API and single-origin CORS; a token is the next step if form posts were accepted.
