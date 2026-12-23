import { sequelize } from '../db.js';

// Indexes of the data_records table (DBP package).
//
// Every index starts with datasetId, because every query is scoped to one
// dataset. The remaining columns follow the access patterns of the explorer:
// an equality filter first, then the sort column, then id as the tie-breaker
// (the API sorts by "<column>, id" in the same direction, so the index order is
// the final order and no sorting step is needed). Trailing columns (id, value)
// let counts and aggregations be answered from the index alone ("covering").
//
// Measured justification: docs/dbp-optimization-results.md
export const RECORD_INDEXES = [
  // Default view, sort by timestamp; monthly aggregation without filters.
  { name: 'idx_records_ds_ts', fields: ['datasetId', 'timestamp', 'id', 'value'] },
  // Category + region filter, sorted by value; filtered count.
  {
    name: 'idx_records_ds_cat_reg_val',
    fields: ['datasetId', 'category', 'region', 'value', 'id'],
  },
  // Category filter, sorted by timestamp; aggregations by category and month.
  {
    name: 'idx_records_ds_cat_ts',
    fields: ['datasetId', 'category', 'timestamp', 'id', 'value'],
  },
  // Region filter, sorted by value; aggregation by region.
  { name: 'idx_records_ds_reg_val', fields: ['datasetId', 'region', 'value', 'id'] },
  // No filter, sorted by value; deep pagination by value.
  { name: 'idx_records_ds_val', fields: ['datasetId', 'value', 'id'] },
];

// Indexes created by earlier milestones; replaced by the set above.
export const LEGACY_RECORD_INDEXES = [
  'data_records_dataset_id',
  'data_records_dataset_id_timestamp',
  'data_records_dataset_id_category',
  'idx_records_dataset_region_value',
];

export function createIndexSql(index, table = 'data_records') {
  return (
    `CREATE INDEX IF NOT EXISTS ${index.name} ON ${table} ` +
    `(${index.fields.join(', ')})`
  );
}

// Bring an existing database up to date: drop superseded indexes, create the
// current ones and refresh the planner statistics when something was created.
// (Sequelize's sync() never drops indexes and does not run ANALYZE.)
export async function ensureIndexes() {
  const [before] = await sequelize.query(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'data_records'"
  );
  const existing = new Set(before.map((row) => row.name));

  for (const name of LEGACY_RECORD_INDEXES) {
    await sequelize.query(`DROP INDEX IF EXISTS ${name}`);
  }

  let created = false;

  for (const index of RECORD_INDEXES) {
    if (!existing.has(index.name)) {
      await sequelize.query(createIndexSql(index));
      created = true;
    }
  }

  let analysed = 0;

  try {
    const [rows] = await sequelize.query(
      "SELECT COUNT(DISTINCT idx) AS total FROM sqlite_stat1 WHERE tbl = 'data_records'"
    );
    analysed = Number(rows[0].total);
  } catch {
    // sqlite_stat1 does not exist until the first ANALYZE.
  }

  if (created || analysed < RECORD_INDEXES.length) {
    await sequelize.query('ANALYZE data_records');
  }
}
