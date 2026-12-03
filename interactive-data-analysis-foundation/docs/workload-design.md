# Workload Design
## Interactive Data Analysis Platform

### 1. Purpose

This document defines the datasets, user operations and performance scenarios used to evaluate the platform.

The workload supports the two assigned topics:

- WRK: Browser Worker Computation.
- DBP: Data-Intensive Query Optimization.

### 2. Dataset Characteristics

The platform will use a reproducible synthetic dataset.

Minimum volume:
- 100,000 DataRecords.
- At least 5 categories.
- At least 5 regions.
- Multiple datasets.
- Records distributed across a realistic timestamp range.

Each record contains:
- id
- datasetId
- timestamp
- category
- value
- region

The seed generator will use a fixed random seed so that experiments can be repeated with the same data.

### 3. Dataset Generation

The seed process will:
1. Create test users.
2. Create multiple datasets.
3. Generate at least 100,000 records.
4. Assign categories and regions.
5. Generate numeric values and timestamps.
6. Insert records efficiently in batches.
7. Verify the final record count.

### 4. WRK — Browser Worker Computation Workload

Objective:

Compare computation performed on the browser's main thread with computation performed in a Web Worker.

Test operation:

Calculate statistical summaries for a selected dataset, including:
- Count
- Sum
- Average
- Minimum
- Maximum
- Standard deviation

Test scenarios:
1. Run the calculation on the main thread.
2. Measure execution time.
3. Measure UI responsiveness while calculating.
4. Run the same calculation in a Web Worker.
5. Measure execution time and UI responsiveness.
6. Compare the results to verify equivalence.

Dataset sizes:
- 10,000 records.
- 50,000 records.
- 100,000 records.

Measurements:
- Main-thread execution time.
- Worker execution time.
- UI responsiveness.
- Result correctness.

The experiment must use equivalent input data and the same calculation in both approaches.

### 5. DBP — Database Query Optimization Workload

Objective:

Measure the effect of database indexes on frequently executed queries.

Test queries:

**Query A: Dataset filtering**

Retrieve records belonging to a selected dataset.

**Query B: Date filtering**

Retrieve records belonging to a dataset within a timestamp range.

**Query C: Category filtering**

Retrieve records belonging to a dataset and category.

Test procedure:
1. Run queries without the selected performance indexes.
2. Record execution times.
3. Capture SQLite EXPLAIN QUERY PLAN output.
4. Create the selected indexes.
5. Run the same queries again.
6. Record execution times.
7. Compare query plans and results.

Measurements:
- Query execution time.
- Query plan.
- Number of records returned.
- Correctness of results.

Pagination tests must verify that pages contain the expected records without duplicates or omissions.

### 6. Load Testing Workload

Use k6 to simulate three levels of concurrent users.

| Level | Virtual users | Duration |
|---|---:|---|
| Low | 5 | 1 minute |
| Medium | 25 | 2 minutes |
| High | 50 | 3 minutes |

Simulated operations:
- Log in.
- List datasets.
- Search records.
- Filter records.
- Retrieve paginated results.
- Request statistics.

Record:
- Requests per second.
- Median response time (p50).
- 95th percentile response time (p95).
- Error rate.
- Resource utilization where available.

The test must use the same application configuration and dataset for comparable runs.

### 7. Reproducibility

All performance tests must document:
- Dataset size.
- Seed configuration.
- Hardware and operating system.
- Node.js version.
- Database configuration.
- Index configuration.
- Test duration.
- Concurrent user count.

The same test scenarios should be repeatable.

### 8. Success Criteria

- At least 100,000 records can be seeded and queried.
- Main-thread and Worker calculations return equivalent results.
- Worker computation allows the interface to remain responsive during heavy computation.
- Database query plans and execution times can be compared before and after indexing.
- Pagination returns correct results.
- Three load-test levels produce documented performance measurements.