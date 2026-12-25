# Database Design

SQLite (one file, `server/data/database.sqlite`) accessed through Sequelize 6. Tables are created by
`sequelize.sync()`; constraints and indexes added later are created idempotently by `ensureConstraints()` at
start-up, because `sync()` does not alter existing tables.

## Tables

### users
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | primary key |
| username | STRING(50) | required, unique |
| email | STRING(255) | required, unique, valid e-mail |
| passwordHash | STRING(255) | required (bcrypt) |
| role | ENUM | `analyst` or `admin`, required |
| createdAt, updatedAt | DATE | |

### datasets
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | primary key |
| name | STRING(120) | required, 2-120 characters |
| description | TEXT | optional |
| source | STRING(255) | required, default `generated` |
| recordCount | INTEGER | required, default 0, at least 0 |
| status | ENUM | `pending`, `processing`, `ready`, `failed`; default `pending` |
| createdBy | INTEGER | FK users.id, ON DELETE RESTRICT |
| createdAt, updatedAt | DATE | |

Indexes: `createdBy`, `status`. The allowed state changes are described in `docs/architecture.md`, section 5.

### data_records
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | primary key |
| datasetId | INTEGER | FK datasets.id, ON DELETE CASCADE |
| timestamp | DATE | required |
| category | STRING(60) | required |
| region | STRING(80) | required |
| value | FLOAT | required, at least 0 |
| metadata | JSON | optional |
| createdAt, updatedAt | DATE | |

Indexes (DBP, defined in `server/src/db/indexes.js`):

| Index | Columns |
|---|---|
| `idx_records_ds_ts` | datasetId, timestamp, id, value |
| `idx_records_ds_cat_reg_val` | datasetId, category, region, value, id |
| `idx_records_ds_cat_ts` | datasetId, category, timestamp, id, value |
| `idx_records_ds_reg_val` | datasetId, region, value, id |
| `idx_records_ds_val` | datasetId, value, id |

### saved_analyses
| Column | Type | Constraints |
|---|---|---|
| id | INTEGER | primary key |
| name | STRING(120) | required |
| description | TEXT | optional |
| configuration | JSON | required, validated strictly by the API |
| results | JSON | optional |
| createdBy | INTEGER | FK users.id, ON DELETE CASCADE |
| datasetId | INTEGER | FK datasets.id, ON DELETE CASCADE |
| createdAt, updatedAt | DATE | |

Unique index `uniq_saved_analyses_owner_name (createdBy, name)`: a user cannot have two analyses with the
same name. This is enforced by the database; the API turns the violation into 409.

### sessions
Managed by `connect-session-sequelize` (table `sessions`: sid, expires, data). Expired rows are removed
every 15 minutes.

## Relationships

- a user creates many datasets (a user with datasets cannot be deleted: RESTRICT)
- a dataset has many records (deleting the dataset deletes them)
- a user has many saved analyses; a dataset has many saved analyses (both cascade)

## Integrity rules held by the database or the server

- unique username, e-mail and (owner, analysis name);
- foreign keys on every relation, so there are no orphaned records or analyses;
- non-null columns and the non-negative `value` and `recordCount`;
- dataset state changes are conditional updates that check the previous state (see architecture, section 5);
- `recordCount` is recalculated from the real rows whenever the state changes.

## Data volume and seed

`npm run seed --workspace server` creates the administrator `seed_admin` (password `SeedAdmin123!`) and the
dataset "Generated Test Dataset" with 100,000 records produced by a seeded random generator, so the data is
identical on every machine. It also creates the indexes and runs `ANALYZE`.
E2E tests use a separate file with 237 deterministic records (`server/src/seeders/e2eData.js`).

## Pagination and DBP

Records are read one page at a time, sorted by `<column>, id`, either by offset (`page`) or by keyset
(`after`). Query plans, timings and the reasoning for each index are in `docs/dbp-optimization-results.md`
and ADR-002.
