// Creates a fresh, small database for the end-to-end tests.
//
// Started by Playwright (see playwright.config.js) with
//   DATABASE_FILE=server/data/e2e-database.sqlite
// It deletes that file first, so it refuses to run against any other database:
// your development data can never be removed by accident.

import fs from 'node:fs';
import bcrypt from 'bcrypt';

import { sequelize } from '../db.js';
import { ensureConstraints } from '../db/constraints.js';
import { User, Dataset, DataRecord } from '../models/index.js';
import {
  E2E_DATASET_NAME,
  E2E_PASSWORD,
  E2E_USERS,
  generateE2eRecords,
} from './e2eData.js';

const target = process.env.DATABASE_FILE;

if (!target || !/e2e/i.test(target)) {
  console.error('Refusing to run: DATABASE_FILE must be set and contain "e2e".');
  process.exit(1);
}

for (const suffix of ['', '-journal', '-wal', '-shm']) {
  fs.rmSync(`${target}${suffix}`, { force: true });
}

await sequelize.sync({ force: true });
await ensureConstraints();

const passwordHash = await bcrypt.hash(E2E_PASSWORD, 10);
const users = {};

for (const [key, definition] of Object.entries(E2E_USERS)) {
  users[key] = await User.create({ ...definition, passwordHash });
}

const records = generateE2eRecords();

const dataset = await Dataset.create({
  name: E2E_DATASET_NAME,
  description: 'Deterministic data for the end-to-end tests',
  source: 'e2e',
  recordCount: records.length,
  status: 'ready',
  createdBy: users.admin.id,
});

await DataRecord.bulkCreate(records.map((record) => ({ ...record, datasetId: dataset.id })));

await sequelize.close();
console.log(`E2E database ready: ${records.length} records, ${Object.keys(users).length} users.`);
