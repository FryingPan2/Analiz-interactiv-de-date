
import { Sequelize } from 'sequelize';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

// Use a separate SQLite database when running automated tests.
const isTestEnvironment = process.env.NODE_ENV === 'test';

const databaseFile = isTestEnvironment
  ? '../data/test-database.sqlite'
  : '../data/database.sqlite';

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: path.resolve(currentDirectory, databaseFile),
  logging: false,
});
