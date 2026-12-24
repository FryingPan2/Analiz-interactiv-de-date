
import { Sequelize } from 'sequelize';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

// Use a separate SQLite database when running automated tests.
const isTestEnvironment = process.env.NODE_ENV === 'test';

const databaseFile = isTestEnvironment
  ? '../data/test-database.sqlite'
  : '../data/database.sqlite';

// DATABASE_FILE selects another SQLite file (used by the end-to-end tests);
// BENCHMARK_DATABASE does the same for the DBP benchmark (src/benchmarks/dbp.js).
// Neither has any effect unless it is set.
const overrideFile = process.env.DATABASE_FILE || process.env.BENCHMARK_DATABASE;

const storage = overrideFile
  ? path.resolve(overrideFile)
  : path.resolve(currentDirectory, databaseFile);

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage,
  logging: false,
});
