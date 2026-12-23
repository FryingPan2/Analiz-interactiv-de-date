
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { faker } from '@faker-js/faker';

import { sequelize } from '../db.js';
import { ensureConstraints } from '../db/constraints.js';
import {
  User,
  Dataset,
  DataRecord,
} from '../models/index.js';

// Reproducibility settings
const SEED = 20261123;
const TOTAL_RECORDS = 100000;
const BATCH_SIZE = 5000;

// Possible values for generated records
const CATEGORIES = [
  'Electronics',
  'Furniture',
  'Clothing',
  'Food',
  'Sports',
];

const REGIONS = [
  'North',
  'South',
  'East',
  'West',
  'Central',
];

async function seedDatabase() {
  try {
    // Use the same random sequence every time.
    faker.seed(SEED);

    // Ensure the database and tables exist.
    await sequelize.authenticate();
    await sequelize.sync();

    console.log('Database connection established.');

    // Create a dedicated test user if one doesn't exist.
    const passwordHash = await bcrypt.hash(
      'SeedAdmin123!',
      10
    );

    const [user] = await User.findOrCreate({
      where: {
        username: 'seed_admin',
      },
      defaults: {
        username: 'seed_admin',
        email: 'seed_admin@example.com',
        passwordHash,
        role: 'admin',
      },
    });

    // Create one dedicated test dataset.
    const [dataset] = await Dataset.findOrCreate({
      where: {
        name: 'Generated Test Dataset',
      },
      defaults: {
        name: 'Generated Test Dataset',
        description: 'Reproducible dataset containing 100,000 records.',
        source: 'faker-seeder',
        recordCount: 0,
        status: 'pending',
        createdBy: user.id,
      },
    });

    // Mark the dataset as being regenerated.
    await dataset.update({
      status: 'processing',
    });

    // Delete only the records belonging to this test dataset.
    // Other datasets and their records remain untouched.
    await DataRecord.destroy({
      where: {
        datasetId: dataset.id,
      },
    });

    console.log('Generating records...');

    const startDate = new Date('2025-01-01T00:00:00.000Z');
    const endDate = new Date('2026-01-01T00:00:00.000Z');

    let batch = [];

    for (let i = 0; i < TOTAL_RECORDS; i++) {
      const timestamp = faker.date.between({
        from: startDate,
        to: endDate,
      });

      batch.push({
        datasetId: dataset.id,
        timestamp,
        category: faker.helpers.arrayElement(CATEGORIES),
        region: faker.helpers.arrayElement(REGIONS),
        value: faker.number.float({
          min: 1,
          max: 10000,
          fractionDigits: 2,
        }),
        metadata: {
          reference: `REF-${String(i + 1).padStart(6, '0')}`,
          generated: true,
        },
      });

      // Insert records in batches to control memory usage.
      if (batch.length === BATCH_SIZE) {
        await DataRecord.bulkCreate(batch);
        batch = [];

        console.log(
          `Inserted ${i + 1} of ${TOTAL_RECORDS} records.`
        );
      }
    }

    // Insert any remaining records.
    if (batch.length > 0) {
      await DataRecord.bulkCreate(batch);
    }

    // Update the dataset after successful insertion.
    await dataset.update({
      recordCount: TOTAL_RECORDS,
      status: 'ready',
    });

    // Create the indexes and refresh the query planner statistics.
    await ensureConstraints();

    console.log('Seeding completed successfully.');
    console.log(`User: ${user.username}`);
    console.log(`Dataset: ${dataset.name}`);
    console.log(`Total records: ${TOTAL_RECORDS}`);
  } catch (error) {
    console.error('Seeding failed:', error);

    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

seedDatabase();
