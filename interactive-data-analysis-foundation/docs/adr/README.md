# Architecture decision records

| ADR | Package | Title |
|---|---|---|
| [ADR-001](ADR-001-wrk-web-worker.md) | WRK | Move the heavy analysis into a Web Worker |
| [ADR-002](ADR-002-dbp-query-optimization.md) | DBP | Covering indexes and keyset pagination for data-intensive queries |

Each ADR contains: problem, alternatives, decision, experiment/tests, limitations.

These two records are the only architectural decision records of the project. Cross-cutting decisions
(authentication, shared dataset catalogue, CSRF policy, SQLite) are listed in `docs/architecture.md`, section 8.
Measured evidence: [WRK results](../wrk-benchmark-results.md), [DBP results](../dbp-optimization-results.md),
[capacity](../capacity.md).
