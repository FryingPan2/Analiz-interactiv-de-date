# Requirements
# Project Requirements — Interactive Data Analysis Platform

## 1. Project Overview

The Interactive Data Analysis Platform is a web application that allows users to explore, filter, analyze, and visualize large datasets. It demonstrates browser-based computation using Web Workers and database query optimization using indexing and pagination.

The application will use JavaScript ES modules, Node.js, Express, React, Vite, Sequelize, and SQLite.

## 2. User Roles

### Analyst
- Log in and log out.
- View available datasets.
- Filter, sort, and paginate records.
- Run data analysis.
- Save and export analysis results.

### Administrator
- Perform all Analyst actions.
- Create, load, process and delete datasets (lifecycle in `docs/architecture.md`, section 5).
- List and delete any user's saved analyses.
- Administrator accounts are created by the seeder; there is no user-management screen.

## 3. Functional Requirements

### FR-01: Authentication and Authorization
- Users must authenticate before accessing protected functionality.
- Passwords must be securely hashed.
- The system must distinguish Analyst and Administrator roles.
- Unauthorized users must receive appropriate HTTP error responses.

### FR-02: Dataset Management
- Users can view available datasets.
- Administrators can create, load, change the state of, and delete datasets.
- Each dataset contains metadata and associated data records.
- A dataset moves through the states `pending`, `processing`, `ready` and `failed` under explicit rules (a dataset without records cannot be processed; a processing dataset cannot be deleted; `ready` is final). The rules are enforced by the server.

### FR-03: Data Exploration
- Users can browse records.
- Users can filter records by relevant fields.
- Users can sort records by supported fields.
- Users can navigate results through server-side pagination.

### FR-04: Data Analysis
- Users can calculate summary statistics, including count, sum, average, minimum, maximum, and standard deviation.
- Results must be displayed clearly in the user interface.
- Users can save analysis results.

### FR-05: Browser Worker Computation (WRK)
- The system must support computation on the browser's main thread and in a JavaScript Web Worker.
- Both approaches must execute equivalent calculations.
- Execution time must be measured for datasets of 10,000, 50,000, and 100,000 records.
- The application must demonstrate the effect on user-interface responsiveness.
- Results from both approaches must be compared for correctness.

### FR-06: Data-Intensive Query Optimization (DBP)
- The database must contain at least 100,000 seeded records.
- Query execution plans must be inspected using SQLite EXPLAIN QUERY PLAN.
- Query performance must be measured before and after indexing.
- Appropriate database indexes must be implemented.
- Server-side pagination must be used.
- Pagination must return correct records without unintended duplication or omission.
- The application must avoid loading the entire dataset into browser memory.

### FR-07: Saving and Exporting
- Users can save analysis results.
- Users can export relevant data or analysis results in a supported format, such as CSV.
- Export operations must respect authorization rules.

### FR-08: External Integration or Simulator
- The system must include a meaningful external integration or reproducible simulator.
- The simulator must demonstrate realistic responses, including successful responses and controlled failure scenarios.
- Its behavior must be documented and repeatable.

## 4. Data Requirements

The relational database must include:

- Users: account details, password hashes, and roles.
- Datasets: dataset metadata and ownership.
- DataRecords: individual records belonging to datasets.
- SavedAnalyses: stored analysis configurations or results.
- Sessions: authentication session information.

Relationships must be enforced through database constraints and appropriate foreign keys.

At least 100,000 reproducible data records must be generated for performance evaluation.

## 5. Non-Functional Requirements

### Performance
- The application must support large datasets.
- Database queries must use appropriate indexes.
- Pagination must limit the amount of data returned.
- Web Workers must prevent intensive calculations from unnecessarily blocking the interface.

### Reliability
- The application must validate input on the server.
- Errors must return consistent responses.
- The interface must display loading, success, empty, and error states.

### Security
- Passwords must be hashed.
- Protected API endpoints must enforce authentication.
- Role-based authorization must be applied.
- Input validation and secure HTTP practices must be implemented.
- Sensitive information must not be exposed in API responses.

### Usability
- The application must be responsive.
- Forms and controls must provide clear feedback.
- Data tables and charts must be understandable.

## 6. Testing Requirements

The project must include:

- Unit tests.
- Backend integration tests.
- Negative tests for authentication and validation.
- End-to-end tests for important user workflows.
- Backend statement coverage of at least 70%.
- Backend branch coverage of at least 60%.

## 7. Load and Capacity Testing

Reproducible load tests must be performed at three levels:

1. 5 virtual users for 1 minute.
2. 25 virtual users for 2 minutes.
3. 50 virtual users for 3 minutes.

The report must include:
- p50 and p95 response times.
- Throughput.
- Error rate.
- Resource usage where measurable.
- Observed capacity and performance limitations.

## 8. Architecture and Technology

- Language: JavaScript ES modules.
- Runtime: Node.js LTS.
- Backend: Express REST API.
- Frontend: React with Vite.
- Database: SQLite with Sequelize ORM.
- Version control: Git.
- Browser computation: JavaScript Web Workers.

The architecture must follow the assignment's requirement for exactly two architectural packages, documented separately with alternatives and justification.

## 9. Deliverables

- Working application.
- Source code and Git history.
- Database schema and seed data.
- API documentation.
- Architecture and design documentation.
- WRK and DBP experiments and results.
- Unit, integration, and end-to-end tests.
- Load and capacity test report.
- Security documentation.
- AI engineering case describing AI assistance, review, and validation.

## 10. Project Milestones

### M1 — Requirements and Design
- Requirements specification.
- Architecture design.
- Database design.
- API design.
- Workload and test planning.
- Architecture decision documentation.

### M2 — Backend Foundation
- Express application.
- Database models and relationships.
- Authentication and authorization.
- Seed data.
- API validation and error handling.
- Backend tests.

### M3 — Frontend and Evaluation
- React interface.
- Data exploration and visualization.
- Web Worker implementation and comparison.
- Database query optimization.
- End-to-end tests.
- Load and capacity tests.
- Final documentation and demonstration.

## 11. Implementation status

All mandatory requirements are implemented. "Evidence" names the tests or documents that show it.

| Requirement | Status | Evidence |
|---|---|---|
| FR-01 Authentication and roles | done | `auth*.test.js`, `security.test.js`, `docs/security.md` |
| FR-02 Dataset management | done (read for all, lifecycle for administrators) | `datasetLifecycle.test.js`, `dataset-lifecycle.spec.js` |
| FR-03 Exploration: filter, sort, paginate on the server | done | `pagination.test.js`, `analysis-workflow.spec.js` |
| FR-04 Analysis: count, sum, average, minimum, maximum, standard deviation, charts | done; aggregations in SQL, statistics in the WRK analysis | `datasets.test.js`, `analysisCore.test.js` |
| FR-05 WRK | done | ADR-001, `docs/wrk-benchmark-results.md`, `docs/packages/WRK.md` |
| FR-06 DBP | done | ADR-002, `docs/dbp-optimization-results.md`, `docs/dbp-benchmark-output.md`, `docs/packages/DBP.md` |
| FR-07 Saving and exporting | done (saved analyses; CSV export of records from the server and of aggregation results from the browser) | `analyses.test.js`, `csvExport.test.js`, E2E |
| FR-08 External integration or simulator | done (enrichment simulator with success, failure and timeout) | `enrichment*.test.js`, `docs/architecture.md` section 7 |
| Backend coverage 70 % / 60 % | 96.1 % / 93.0 % | `docs/testing.md` |
| Load test at 5, 25 and 50 users + saturation | done | `docs/load-test-output.md`, `docs/capacity.md` |
| End-to-end tests | 14 tests | `tests/e2e`, `docs/testing.md` |

Limits that are accepted and documented: no user-management screens, no CSRF token (`docs/security.md`),
no OWASP ZAP scan (that package is not part of this project), and the session store shares the SQLite file with the data.
