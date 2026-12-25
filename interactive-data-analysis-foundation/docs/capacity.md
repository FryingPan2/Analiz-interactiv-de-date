# Capacity Estimate

This document turns the load-test measurements (`docs/load-test-output.md`) into a
capacity statement for the Interactive Data Analysis platform. The three load levels
are defined in `docs/workload-design.md` (section 6); the traffic mix, objectives and session model are in
`docs/load-test-output.md` and `tests/load/profile.js`; scripts are in `tests/load/`.

## 1. What was measured

- **Data:** one dataset of 100,000 seeded records, indexed as described in ADR-002.
- **Traffic mix** (per request): record pages 30%, filtered record pages 30%,
  aggregations 25%, dataset list 5%, deep offset page 5%, keyset (cursor) page 5%.
  Each virtual user session logs in, performs 5 operations with 0.5-1.5 s of think
  time, then ends.
- **Tool:** k6 v2.4.0. The server was started by the orchestrator with a monitor that
  samples process CPU, RSS, event-loop delay and machine CPU once per second.
- **Environment:** AMD Ryzen 7 7735HS (16 logical cores), 15.2 GB RAM, Windows 11,
  Node.js v24.13.1. Server in development mode with request logging on; k6 and the
  server ran on the same machine.
- **Objectives:** error rate < 1%; p95 below 1500 ms (login), 1000 ms (aggregations)
  and 500 ms (everything else).

## 2. Three load levels

All objectives were met at all levels, with 0.00% errors.

| Level | Virtual users | Requests | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
|---|---|---|---|---|---|---|---|
| Low | 5 | 476 | 7.0 | 12.2 | 207.8 | 211.7 | 232.2 |
| Medium | 25 | 4,450 | 34.9 | 13.7 | 215.9 | 253.3 | 357.6 |
| High | 50 | 12,225 | 65.3 | 53.4 | 351.0 | 533.8 | 1,011.1 |

Server resources (percentages are of one core, so values above 100 mean more than one
thread was busy):

| Level | CPU avg / peak (%) | Peak RSS (MB) | Event-loop delay p99, worst second (ms) | Machine CPU avg (%) |
|---|---|---|---|---|
| Low | 22.7 / 70.3 | 102.8 | 14.4 | 5.3 |
| Medium | 110.2 / 181.3 | 193.0 | 66.0 | 12.3 |
| High | 208.0 / 370.5 | 198.5 | 82.0 | 22.6 |

The p95 values at Low and Medium are dominated by the login operation (bcrypt, about
210 ms at idle). Excluding login, typical read operations answer in 6-27 ms at p50
under Low and Medium load. At High load, per-operation p50 grows to about 34-73 ms and
p95 to about 250-310 ms: requests start to wait for each other.

## 3. Saturation experiment

Open-model arrival rates (k6 `ramping-arrival-rate`), 30 s per step, requests are issued
at the requested rate regardless of how slowly the server answers.

| Step | Requested (req/s) | Achieved (req/s) | p50 (ms) | p95 (ms) | Errors | Server CPU avg (% of a core) | Verdict |
|---|---|---|---|---|---|---|---|
| s1 | 20 | 21.7 | 16.9 | 116.9 | 0% | 44.3 | healthy |
| s2 | 40 | 43.0 | 56.3 | 317.2 | 0% | 83.1 | healthy |
| s3 | 80 | 79.1 | 2,448.6 | 3,120.9 | 0% | 94.4 | unhealthy |
| s4 | 160 | 85.8 | 7,700.5 | 9,230.2 | 0% | 95.4 | unhealthy |
| s5 | 240 | 75.8 | 8,149.0 | 9,273.5 | 0% | 95.4 | unhealthy |
| s6 | 320 | 79.0 | 8,004.7 | 8,873.5 | 0% | 93.6 | unhealthy |
| s7 | 480 | 77.7 | 7,906.7 | 8,909.1 | 0% | 98.4 | unhealthy |
| s8 | 640 | 73.6 | 7,967.3 | 9,286.6 | 0% | 95.6 | unhealthy |

A step is healthy when the error rate is below 1%, at least 95% of the requested rate
is achieved and p95 is at most 1000 ms.

Observations:

- Throughput stops growing at roughly **75-86 req/s** whatever rate is requested.
- There are **no errors**. The server never rejects work; it queues it. The symptom of
  overload is latency (8-9 s at p95), not failures. k6 needed its maximum of 600 virtual
  users and dropped 44,148 iterations it could not start.
- All operations degrade together (p50 5.5-7.6 s, p95 7.1-9.1 s for each operation), including the cheapest
  one (`datasets_list`, p50 5.5 s). This is a queue in front of a shared resource, not
  one slow endpoint.
- Machine CPU stayed at 11.6-13.8% while the server process sat at 93.6-98.4% of one core
  from s3 on. Event-loop delay p99 was 15.7 ms at s1, 173.2 ms at s2 and peaked at
  288.6 ms at s3.

## 4. Capacity statement

| Quantity | Value | Basis |
|---|---|---|
| Sustainable throughput (objectives met) | about 40 req/s of this mix | step s2 |
| Maximum throughput (saturation) | about 80 req/s | plateau in steps s3-s8 |
| Closed-model run that met objectives | 50 virtual users, 65.3 req/s average over 3 min | High level |

Interpretation: the two experiments answer different questions. In the High level
(closed model) each of the 50 users waits for its answer and thinks 0.5-1.5 s, so the
load adjusts itself to the server and 65.3 req/s was reached with p95 of 351 ms. In the
saturation experiment (open model) requests arrive at a fixed rate whether or not the
server keeps up; there, 43 req/s was healthy and 79 req/s was not. No open-model step
between 43 and 79 req/s was run, so the limit lies somewhere in that range. For
planning we use the conservative figure: **about 40 req/s sustainable, with 80 req/s as
a hard ceiling**.

In the closed model one virtual user produced about 1.3 req/s (65.3 req/s / 50 users),
so 40 req/s corresponds to roughly 30 simultaneously active users. This is derived from
the measured ratio, not measured directly, and does not count users who are idle.

## 5. Bottleneck

The service is **CPU-bound on a single thread**:

1. The server process runs at 93.6-98.4% of one core from s3 on while the machine as a
   whole is at 11.6-13.8% CPU, so there is plenty of unused hardware.
2. Event-loop delay p99 grows from 15.7 ms (s1) to 173.2 ms (s2) and 288.6 ms (s3), meaning the JavaScript
   thread cannot take new work promptly.
3. Node.js runs JavaScript on one thread, and the application uses a single SQLite
   connection (statements are serialized). Both are architectural properties of the
   current design, not tuning mistakes.

### Where the per-request time goes (sequential check)

To see what the single core is spent on, we timed 500 sequential (no concurrency)
requests with a logged-in session, on a copy of the 100,000-row database, in a Linux
sandbox (Node 22, no load generator). This is a relative comparison, not a capacity
figure.

| Configuration | `GET /api/datasets` p50 (ms) | Records page p50 (ms) |
|---|---|---|
| Defaults (session touch on, logging on) | 6.71 | 13.96 |
| Session touch disabled (`SESSION_DISABLE_TOUCH=true`) | 4.25 | 10.71 |
| Logging silenced (`HTTP_LOG_LEVEL=silent`) | 6.75 | 12.97 |
| Both | 4.19 | 11.00 |

Finding: with `resave: false`, `express-session` calls the store's `touch()` on every
authenticated request, and `connect-session-sequelize` implements it as an extra
`UPDATE sessions SET expires = ...` on the single SQLite connection. That costs about
2.5 ms per request, roughly **35% of the cost of the cheapest endpoint** and 20-25% of
a records page. Disabling it makes sessions expire a fixed 24 h after the last write
instead of sliding, which is a behavioural trade-off. Logging cost was negligible in
this check (output was discarded); on a Windows console it is likely higher, but that
was not measured.

These switches are **off by default**: this project's assigned packages are WRK and DBP,
and the session store is outside them. The change is available as an optional,
documented experiment and was not applied to the measured runs above.

## 6. Limits of this measurement

- k6 and the server shared one machine, so they competed for CPU (machine CPU stayed
  low, so this effect is small but not zero).
- The server ran in development mode with request logging on; a production build
  without logging would be somewhat faster.
- Each configuration was run once, with no repetitions, so there are no confidence
  intervals. Differences of a few percent are noise.
- A 30-second step is short; slower effects (memory growth, SQLite file growth) are not
  covered. Peak RSS was stable at about 200 MB at the High level.
- One dataset size (100,000 rows) and one traffic mix were used.
- Results are valid for comparison on this machine, not as absolute numbers for other
  hardware.

## 7. How to raise capacity

In order of expected benefit for effort:

1. **Skip the per-request session UPDATE** (`SESSION_DISABLE_TOUCH=true`), or use
   `rolling`-style refresh only on writes. Saves about 2.5 ms of about 7-14 ms per
   request in the sequential check.
2. **Run several Node processes** (Node `cluster` or a reverse proxy) so more than one
   core is used. This needs a session store and database that tolerate several
   processes; SQLite would then be the next limit, and a server database such as
   PostgreSQL would remove it.
3. **Reduce login cost** only if logins dominate: bcrypt cost 12 takes about 210 ms of
   CPU per login and was the largest single contributor at the High level. Lowering the
   cost weakens password hashing and is not recommended.
4. **Cache aggregation results** for repeated identical queries (they are the most
   expensive read: p50 24-73 ms).

## 8. How to reproduce

```bash
npm run load:smoke   # quick check
npm run load         # full campaign; writes docs/load-test-output.md
```

Optional experiment: start the server with `SESSION_DISABLE_TOUCH=true` and
`HTTP_LOG_LEVEL=silent`, repeat `npm run load -- --only=saturation`, and compare the
last healthy step with the table in section 3.
