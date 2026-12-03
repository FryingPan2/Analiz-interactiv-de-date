# Architecture Decision Records (ADRs)

## ADR-001: Browser Worker Computation (WRK)

**Status:** Accepted

### Context
The application must perform computationally intensive data analysis on datasets containing at least 100,000 records. Running these calculations on the browser's main thread can make the interface unresponsive.

### Decision
Use the JavaScript Web Worker API to move computationally intensive calculations away from the main browser thread.

### Implementation
- Implement an analysis function that can run both on the main thread and inside a Web Worker.
- Compare execution time for datasets of 10,000, 50,000, and 100,000 records.
- Measure interface responsiveness during execution.
- Verify that both approaches produce equivalent results.
- Display execution time and comparison results in the interface.

### Alternatives considered
- Main-thread-only computation: simpler, but can block the interface.
- Server-side computation: reduces browser workload, but does not demonstrate browser worker computation.

### Consequences
The application requires additional worker code and communication between the main thread and worker. In return, the interface can remain responsive during intensive calculations.

---

## ADR-002: Data-Intensive Query Optimization (DBP)

**Status:** Accepted

### Context
The application must store and analyze at least 100,000 records. Queries must remain efficient as the dataset grows, and the application must not load the entire dataset into browser memory.

### Decision
Use Sequelize with SQLite and optimize database queries through appropriate indexes, filtering, sorting, and pagination.

### Implementation
- Seed at least 100,000 reproducible records.
- Measure baseline query execution times.
- Inspect query plans using SQLite `EXPLAIN QUERY PLAN`.
- Add indexes based on the queries being evaluated.
- Measure query execution times again after indexing.
- Compare before-and-after performance.
- Implement server-side pagination and verify that pages contain correct, non-duplicated records.

### Alternatives considered
- Loading all records and filtering in the browser: unsuitable for large datasets.
- Running unindexed queries: simpler initially, but potentially slower as data grows.
- Using a different database: possible, but SQLite is sufficient for this project's relational data and reproducible local testing.

### Consequences
The project requires additional database indexes and performance measurements. Query performance should improve for suitable access patterns, while pagination limits the amount of data transferred and held in memory.

---

## Decision summary

| Topic | Selected approach |
|---|---|
| WRK | JavaScript Web Workers |
| DBP | Sequelize, SQLite, indexing, query-plan analysis, and pagination |

Both topics will be demonstrated and evaluated through reproducible experiments and documented results.