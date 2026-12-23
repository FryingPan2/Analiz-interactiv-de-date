
import { Sequelize } from 'sequelize';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

// Use a separate SQLite database when running automated tests.
const isTestEnvironment = process.env.NODE_ENV === 'test';

const databaseFile = isTestEnvironment
  ? '../data/test-database.sqlite'
  : '../data/database.sqlite';

// The DBP benchmark runs on a private copy of the database (see
// src/benchmarks/dbp.js). The variable has no effect unless it is set.
const storage = process.env.BENCHMARK_DATABASE
  ? path.resolve(process.env.BENCHMARK_DATABASE)
  : path.resolve(currentDirectory, databaseFile);

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage,
  logging: false,
});
