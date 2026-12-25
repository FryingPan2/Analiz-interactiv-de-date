# REST API

Base URL `/api`; JSON in and out (except the two downloads). Authentication is a session cookie (`ida.sid`)
set by login. Every endpoint except register, login and health needs a session (401 otherwise).

## Errors

| Status | Meaning | Body |
|---|---|---|
| 400 | invalid input | `{ "error": "Validation Error", "message" or "details": [...] }` |
| 401 | no valid session | `{ "error": "Unauthorized", "message": ... }` |
| 403 | role not allowed | `{ "error": "Forbidden", "message": ... }` |
| 404 | unknown object, or an object the caller may not know exists | `{ "error": "Not Found", "message": ... }` |
| 409 | conflict with current state or a unique rule | `{ "error": "Conflict", "code": ..., "message": ... }` |
| 413 / 429 | body over 1 MB / rate limit | JSON message |
| 500 | unexpected; generic message, cause only in the server log | `{ "error": "Internal Server Error", "message": ... }` |

Conflict codes: `INVALID_TRANSITION` (adds `allowedTransitions`), `DATASET_EMPTY`, `DATASET_NOT_PENDING`,
`DATASET_PROCESSING`, `STATE_CHANGED`.

## Authentication

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | /auth/register | public, limited to 30/hour/address | `{ username, email, password }`; always creates an analyst |
| POST | /auth/login | public, 20 failed attempts/15 min/address | `{ username, password }`; regenerates the session |
| GET | /auth/me | session | current user |
| POST | /auth/logout | session | destroys the session |
| GET | /health | public | `{ status: "ok" }` |
| GET | /admin/check | admin | confirms the role |

## Datasets: reading (any logged-in user)

| Method | Path | Description |
|---|---|---|
| GET | /datasets | catalogue with `status`, `recordCount`, `allowedTransitions` |
| GET | /datasets/:id | one dataset |
| GET | /datasets/:id/records | one page of records |
| GET | /datasets/:id/filters | distinct categories and regions |
| GET | /datasets/:id/aggregations | grouped statistics computed in SQL |
| GET | /datasets/:id/values | binary `Float64Array` of values (WRK), optional `category`, `region` |
| GET | /datasets/:id/worker-data | every record as `{ id, value }` in JSON; used by the first WRK benchmark (`WorkerBenchmark.jsx`), the binary `/values` endpoint is the lighter alternative |
| GET | /datasets/:id/export.csv | filtered records as CSV, streamed in batches |
| GET | /datasets/:id/records/:recordId/enrichment | simulated external service, `scenario=success\|failure\|timeout` answering 200, 503 and 504; other values 400 |

Records query: `page` (default 1) or `after` (keyset cursor; not both), `limit` (1-100, default 50),
`sortBy` (`timestamp`, `category`, `region`, `value`), `sortOrder` (`ASC`, `DESC`), `category`, `region`.
The answer contains `records`, `count` (total matching rows), `page`, `limit`, `totalPages`, `nextCursor`, `sortBy`, `sortOrder` and `filters`.
Aggregations query: `groupBy` (`category`, `region`, `month`), optional `category`, `region`.

## Datasets: lifecycle (administrator only)

| Method | Path | Body | Result |
|---|---|---|---|
| POST | /datasets | `{ name, description?, source? }` | 201, new `pending` dataset with 0 records |
| POST | /datasets/:id/records | `{ records: [{ timestamp, category, region, value, metadata? }] }`, 1-1000 items | 201 `{ added, dataset }`; 409 unless `pending` |
| PATCH | /datasets/:id/status | `{ status }` | 200 `{ dataset }`; 409 for an illegal transition or an empty dataset |
| DELETE | /datasets/:id | | 204; 409 while `processing` |

Unknown fields in these bodies are rejected (no mass assignment of `status`, `createdBy`, `recordCount`).

## Saved analyses

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | /analyses | session | `{ datasetId, name, description?, configuration }`; 409 if the name already exists for this user |
| GET | /analyses | session | `page`, `limit` (max 100), `datasetId`, `scope=own\|all` (`all` only for admin, else 403) |
| GET | /analyses/:id | owner or admin | another analyst gets 404 |
| PATCH | /analyses/:id | owner only | admin cannot edit someone else's analysis |
| DELETE | /analyses/:id | owner or admin | 204 |

`configuration` accepts only known keys: `groupBy`, `metric`, `view`, `category`, `region`, `sortBy`,
`sortOrder`, `limit`.

## Package boundaries

- **WRK**: the browser downloads values once (`/values`) and the worker computes; the worker never calls the API.
- **DBP**: filtering, sorting, pagination and aggregation happen in the database; the browser never loads a whole dataset
  except the optional WRK download of one numeric column.
