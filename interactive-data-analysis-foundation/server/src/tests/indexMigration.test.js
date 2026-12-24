import { describe, it, expect, beforeAll, afterAll } from 'vitest';

import { sequelize } from '../db.js';
import { User, Dataset, DataRecord } from '../models/index.js';
import {
  RECORD_INDEXES,
  LEGACY_RECORD_INDEXES,
  createIndexSql,
  ensureIndexes,
} from '../db/indexes.js';

async function indexNames() {
  const [rows] = await sequelize.query(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'data_records'"
  );
  return rows.map((row) => row.name);
}

describe('Index migration for existing databases', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });

    // ANALYZE records nothing for an empty table, so give it some rows.
    const user = await User.create({
      username: 'migration_user',
      email: 'migration@example.com',
      passwordHash: 'not-a-real-hash',
      role: 'analyst',
    });
    const dataset = await Dataset.create({
      name: 'Migration dataset',
      description: 'For index migration tests',
      source: 'test',
      recordCount: 20,
      status: 'ready',
      createdBy: user.id,
    });

    await DataRecord.bulkCreate(
      Array.from({ length: 20 }, (_, index) => ({
        datasetId: dataset.id,
        timestamp: new Date(Date.UTC(2026, index % 12, 1)),
        category: index % 2 === 0 ? 'Food' : 'Sports',
        region: index % 3 === 0 ? 'North' : 'South',
        value: index,
      }))
    );
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('builds the SQL for an index', () => {
    expect(createIndexSql({ name: 'idx_demo', fields: ['a', 'b'] })).toBe(
      'CREATE INDEX IF NOT EXISTS idx_demo ON data_records (a, b)'
    );
  });

  it('replaces the milestone-2 indexes with the current set and gathers statistics', async () => {
    // Recreate the situation of a database built by the previous milestone.
    for (const index of RECORD_INDEXES) {
      await sequelize.query(`DROP INDEX IF EXISTS ${index.name}`);
    }
    await sequelize.query('CREATE INDEX data_records_dataset_id ON data_records (datasetId)');
    await sequelize.query('CREATE INDEX idx_records_dataset_region_value ON data_records (datasetId, region, value)');

    await ensureIndexes();

    const names = await indexNames();

    for (const legacy of LEGACY_RECORD_INDEXES) {
      expect(names).not.toContain(legacy);
    }
    for (const index of RECORD_INDEXES) {
      expect(names).toContain(index.name);
    }

    const [stats] = await sequelize.query("SELECT DISTINCT idx FROM sqlite_stat1 WHERE tbl = 'data_records'");
    expect(stats.length).toBeGreaterThan(0);
  });

  it('is safe to run again', async () => {
    const before = (await indexNames()).sort();
    await ensureIndexes();
    expect((await indexNames()).sort()).toEqual(before);
  });
});
