# DBP — Data-Intensive Query Optimization Results

Detailed, regenerated numbers are in [dbp-benchmark-output.md](dbp-benchmark-output.md),
produced by `npm run bench:dbp`. This page explains what was measured and what it means.
The design decision is in [ADR-002](adr/ADR-002-dbp-query-optimization.md).

## Setup

- Database: SQLite through Sequelize, table `data_records`, dataset 1 with 100,000 seeded records.
- The benchmark runs on a private copy of the database and rebuilds the indexes in three states:
  no index, the four milestone-2 indexes, and the current five covering indexes.
- Each query: 3 warm-up runs, then 15 measured runs; median and p95 reported.
- Queries run in-process (no HTTP), so the numbers isolate the database.
- Environment: AMD Ryzen 7 7735HS (16 logical cores), 15.2 GB RAM, Windows 11, Node.js v24.13.1,
  SQLite 3.44.2 (also printed at the top of the generated file).

## What the measurements show

1. **Filtered and sorted lists** are answered from one index in order, with no temporary
   sort, and finish in 0.2–0.3 ms. With no index they scan all rows (about 20 ms).
2. **Gaps of the milestone-2 indexes** (sort by value without a filter, category filter
   sorted by value, counts on two filters) are closed by the new set: 92.9 ms to 0.30 ms,
   17.5 ms to 0.26 ms and 74.6 ms to 0.32 ms respectively.
3. **Tie-break direction**: `ORDER BY value DESC, id ASC` cannot use an index that is
   ordered `(value, id)` in one direction, so SQLite adds a sort step. Using the same
   direction removes it.
4. **Offset vs keyset**: offset cost grows with the page depth (0.26 ms to 4.9 ms); keyset is
   flat at about 0.24 ms, and returns exactly the same rows.
5. **Aggregations** are covering-index scans; they improved, but they must still read every
   row of the dataset, so they remain in the tens of milliseconds (by category 19.3 ms,
   by region 16.3 ms, by month 75.2 ms).
6. **Write cost**: more indexes make inserts and index builds slower; the generated table
   shows the price of each state: 148 ms with no index, 1,124 ms with the milestone-2 indexes
   and 4,074 ms with the five covering indexes (669 ms to build them on a full table).
7. **N+1**: listing 100 analyses with their dataset and owner takes 201 queries (86 ms) when each
   relation is loaded separately and 1 query (3.1 ms) with eager loading.

## Correctness checks

- All three index states return identical rows for every benchmarked query
  (column "Same result" in the generated table).
- Pagination tests (`server/src/tests/pagination.test.js`) show that offset and cursor
  pages return each record exactly once and in the same order, including heavy ties.
- A live walk of the 100,000 records with the cursor returned 100,000 unique ids for
  each sort field and direction.

## Note on the earlier measurement

An earlier version of this page reported a single query going from 1,052 ms to 0.9 ms
from 10 runs. That figure is not reproduced by the repeatable script, which measures the
same kind of query on a full scan at roughly 20 ms on the benchmark machine, so it
was replaced by the repeatable measurements above.

## Limitations

See ADR-002: write cost, whole-dataset aggregations, keyset pagination restrictions and
machine-dependent absolute numbers.
