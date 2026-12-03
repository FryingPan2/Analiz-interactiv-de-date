
import { sequelize } from '../db.js';

// Add an index designed for the DBP benchmark query.
export async function addOptimizationIndex() {
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_records_dataset_region_value
    ON data_records (datasetId, region, value)
  `);

  console.log(
    'Optimization index created successfully.'
  );
}
