import { sequelize } from '../db.js';
import { ensureIndexes } from './indexes.js';

// Database constraints and indexes that must also exist in databases created before they
// were added to the models (Sequelize's sync() does not alter existing tables).
export async function ensureConstraints() {
  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_saved_analyses_owner_name
    ON saved_analyses (createdBy, name)
  `);

  await ensureIndexes();
}
