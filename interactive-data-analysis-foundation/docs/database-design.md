# Database Design
## Interactive Data Analysis Platform

### 1. Database Technology

- Database: SQLite
- ORM: Sequelize 6
- Primary keys: Auto-incrementing integers
- Relationships: Foreign keys
- Data volume: Minimum 100,000 seeded records

### 2. Tables

#### Users
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | Primary key |
| name | STRING | Required |
| email | STRING | Required, unique |
| passwordHash | STRING | Required |
| role | STRING | analyst or admin |
| createdAt | DATE | Required |
| updatedAt | DATE | Required |

#### Datasets
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | Primary key |
| name | STRING | Required |
| description | TEXT | Optional |
| createdBy | INTEGER | Foreign key: Users.id |
| createdAt | DATE | Required |
| updatedAt | DATE | Required |

#### DataRecords
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | Primary key |
| datasetId | INTEGER | Foreign key: Datasets.id |
| timestamp | DATE | Required |
| category | STRING | Required |
| value | FLOAT | Required |
| region | STRING | Required |
| createdAt | DATE | Required |
| updatedAt | DATE | Required |

#### SavedAnalyses
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | Primary key |
| userId | INTEGER | Foreign key: Users.id |
| datasetId | INTEGER | Foreign key: Datasets.id |
| name | STRING | Required |
| configuration | JSON/TEXT | Required |
| results | JSON/TEXT | Optional |
| createdAt | DATE | Required |
| updatedAt | DATE | Required |

#### Sessions
Managed by connect-session-sequelize.

### 3. Relationships

- Users 1:N Datasets
- Datasets 1:N DataRecords
- Users 1:N SavedAnalyses
- Datasets 1:N SavedAnalyses

### 4. Index Strategy (DBP)

Initial indexes to evaluate:

1. DataRecords(datasetId)
2. DataRecords(datasetId, timestamp)
3. DataRecords(datasetId, category)
4. Datasets(createdBy)

The performance experiment will compare query execution before and after adding selected indexes.

### 5. Data Volume

- Minimum 100,000 DataRecords.
- Seed data must be reproducible.
- Multiple datasets should be represented.
- Records should contain realistic timestamps, categories, regions and numeric values.

### 6. Data Integrity

- Unique user email addresses.
- Required fields must not be null.
- Foreign keys must reference existing records.
- Dataset deletion must not leave orphaned records.
- Saved analyses must reference valid users and datasets.

### 7. Pagination

Record queries must support:

- page
- limit
- sorting
- filtering

The backend must retrieve only the requested page instead of loading all records into memory.

### 8. DBP Evaluation

For each selected query:

1. Execute the baseline query.
2. Record execution time.
3. Capture EXPLAIN QUERY PLAN.
4. Add the selected index.
5. Execute the same query again.
6. Compare timings and query plans.
7. Verify that both approaches return equivalent results.