# ADR-002: Optimize data-intensive queries with covering indexes and keyset pagination (DBP)

**Status:** Accepted

## Problem

The application lists, filters, sorts, counts and aggregates 100,000 records. Without
secondary indexes every such query scans the whole table, deep pages of an
offset-paginated list get slower with the page number, and sorting by a column with
many equal values can repeat or skip rows between pages.

## Alternatives

| Option | Assessment |
|---|---|
| No secondary indexes | Simplest. Every list and aggregate reads the full table (about 20–90 ms here, growing linearly). |
| The four milestone-2 indexes | Good for the default list and region filter, but left gaps: sorting by value with no filter or with a category filter needed a sort over many rows, and counts on category + region scanned many rows. |
| One index per column | Cheap to write, but the optimizer can use only one per query, so filtered and sorted queries still sort. |
| **Five composite covering indexes, all starting with `datasetId`** | Each main access pattern is answered from one index without visiting the table. Costs more on writes. |
| Seven or more indexes | Measured in exploration: about the same read gains, noticeably higher write cost. Rejected. |
| Offset pagination only | Simple, supports page numbers, but deep pages cost more. |
| **Offset plus keyset (cursor) pagination** | Page numbers stay available in the UI; forward-only clients get constant cost per page. |
| Another database | Not needed; SQLite is enough for this volume and keeps the project reproducible. |

## Decision

1. Define the indexes in one file (`server/src/db/indexes.js`), used by the Sequelize model,
   by the seeder and by a migration (`ensureIndexes`) that also drops the old indexes and
   runs `ANALYZE`, so existing databases are upgraded when the server starts.
2. Use the five composite covering indexes listed in `docs/packages/DBP.md`.
3. Sort with `ORDER BY <column> <dir>, id <dir>` (same direction), which both removes the
   temporary sort and makes the order total, a requirement for correct keyset pagination.
4. Keep offset pagination for numbered pages and add `after=<cursor>` keyset pagination.
   The cursor is validated per sort field and bound into the SQL through escaping,
   never concatenated raw.
5. Count with a separate `COUNT` query; fetch `limit + 1` rows in cursor mode to know
   whether a next page exists without counting.

## Experiment and tests

`npm run bench:dbp` copies the seeded database, rebuilds the indexes in three states
(none, milestone 2, optimized) and measures 14 queries, with 3 warm-up and 15 measured runs,
reporting median and p95. It also checks that all three states return the same rows,
records `EXPLAIN QUERY PLAN`, compares the two tie-break directions, offset against
keyset at six depths, the cost of the indexes on writes and index build time, and
N+1 queries against eager loading.

Findings, measured on an AMD Ryzen 7 7735HS, 15.2 GB RAM, Windows 11, Node.js v24.13.1,
SQLite 3.44.2 (full tables in `docs/dbp-benchmark-output.md`, discussion in
`docs/dbp-optimization-results.md`):

- Filtered and sorted lists drop from about 20 ms (full scan) to 0.2–0.3 ms.
- Sorting by value with no filter drops from 92.9 ms with the milestone-2 indexes to 0.30 ms;
  the category-filtered sort by value from 17.5 ms to 0.26 ms.
- The count with two filters drops from 74.6 ms (milestone 2) to 0.32 ms.
- Offset cost grows with depth (0.26 ms at the start, 4.9 ms at row 99,950); keyset stays
  around 0.24 ms and returns the same rows.
- Matching the tie-break direction removes the sort step from the plan in every case where
  an index can serve the order.
- Loading related rows with `include` takes 1 query instead of 201 for 100 rows
  (3.1 ms instead of 86 ms).
- Aggregation by category improves from 55.8 ms (no index) to 19.3 ms; by month it only
  improves from 89.5 ms to 75.2 ms because grouping by a computed month still needs a
  temporary structure.

## Limitations

- Indexes slow down bulk writes: copying 100,000 rows took 4,074 ms with the five
  indexes, 1,124 ms with the milestone-2 indexes and 148 ms with none (about 3.6 and 27 times
  more); building the indexes on a full table took 669 ms. The application
  mostly reads, and the seed is a one-time operation.
- Aggregating over the whole dataset (by category, region or month) still takes tens of
  milliseconds because it has to touch every row; only caching or precomputed summaries
  would remove that.
- Keyset pagination cannot jump to an arbitrary page and depends on a stable sort.
- Numbers come from SQLite on one machine; the ratios matter, not the absolute values.
