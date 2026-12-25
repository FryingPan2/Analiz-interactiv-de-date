# DBP — Data-Intensive Query Optimization

This package shows that the application stays fast on a seeded dataset of 100,000
records, and proves it with query plans, repeatable timings and pagination tests.

| Item | Where |
|---|---|
| Decision record | [ADR-002](../adr/ADR-002-dbp-query-optimization.md) |
| Index definitions (single source of truth) | `server/src/db/indexes.js` |
| Index migration for existing databases | `ensureIndexes()` in `server/src/db/indexes.js`, called from `ensureConstraints()` |
| Paginated records endpoint | `GET /api/datasets/:id/records` in `server/src/routes/datasets.js` |
| Pagination correctness tests | `server/src/tests/pagination.test.js` |
| Repeatable benchmark | `npm run bench:dbp` (writes `docs/dbp-benchmark-output.md`) |
| Results and discussion | [dbp-optimization-results.md](../dbp-optimization-results.md) |

## Seed volume

`npm run seed` creates the dataset "Generated Test Dataset" with 100,000 records
(seeded random generator, so the data is the same on every machine). The seeder
also creates the indexes and runs `ANALYZE`, so the optimizer has statistics.

## Access patterns and indexes

Every index starts with `datasetId`, because every query filters by dataset first.
The indexes are covering for the queries they serve: they contain every column
the query reads, so SQLite never has to visit the table.

| Index | Columns | Serves |
|---|---|---|
| `idx_records_ds_ts` | datasetId, timestamp, id, value | default list (newest first), keyset on timestamp, time-based aggregation |
| `idx_records_ds_cat_reg_val` | datasetId, category, region, value, id | category + region filters, sort by value |
| `idx_records_ds_cat_ts` | datasetId, category, timestamp, id, value | category filter sorted by time, aggregation by category, distinct categories |
| `idx_records_ds_reg_val` | datasetId, region, value, id | region filter, aggregation by region, counts |
| `idx_records_ds_val` | datasetId, value, id | sort by value with no filter, or with a category filter |

## Pagination

Two modes share one endpoint:

- **Offset** (`page=N`): simple, allows jumping to a page, but the database still
  walks past all skipped rows, so deep pages get slower.
- **Keyset / cursor** (`after=<cursor>`): the cursor holds the sort value and `id`
  of the last row; the next page is `WHERE (sortColumn, id) < (?, ?)`. The cost does
  not depend on how deep the page is. The UI uses offset (page numbers); the cursor
  mode is available for clients that only move forward.

In both modes the order is `ORDER BY <column> <dir>, id <dir>`. The `id` column breaks
ties, so rows with equal values are never repeated or skipped between pages, and
using the **same direction** for both columns lets SQLite read the index in order
without a sort step.

## Verification

- `pagination.test.js`: 1,205 rows with many ties; for each of the four sort fields in
  both directions, offset pages and cursor pages return every record exactly once,
  in the same order; filtered pagination; end of data; invalid and hostile cursors
  return 400.
- Live check on the 100,000-row dataset: for all four sort fields and both directions,
  walking the cursor returns 100,000 unique ids (and equals the offset walk for the six
  combinations compared).
- `EXPLAIN QUERY PLAN` for each query is recorded in `docs/dbp-benchmark-output.md`.

## Memory

The server never loads the whole table. Pages use `LIMIT`, counts use `COUNT`,
aggregations run in SQL, and the CSV export streams in batches of 5,000 rows by keyset.
The browser receives one page at a time (at most 100 rows).

## Limitations

- Aggregating the whole dataset still reads 100,000 index entries (10–60 ms). The
  next lever would be caching, which belongs to a different package.
- The indexes make bulk writes slower (see ADR-002); the application is read-heavy.
- Timings depend on the machine; compare states with each other, not with other computers.

## Under load

The indexes keep single queries fast (6-27 ms at p50 for reads on 100,000 rows at 5-25 virtual users), but the
service as a whole is limited by one Node.js process and one SQLite connection: about 40 requests per second
sustained, about 80 at saturation. See [capacity.md](../capacity.md).
