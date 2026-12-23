
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import {
  User,
  Dataset,
  DataRecord,
} from '../models/index.js';


// Collect a binary response body as a Buffer.
function binaryParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

function readDoubles(buffer) {
  const values = [];
  for (let offset = 0; offset < buffer.length; offset += 8) {
    values.push(buffer.readDoubleLE(offset));
  }
  return values;
}

const agent = request.agent(app);

let testDataset;

describe('Dataset API Integration Tests', () => {
  beforeAll(async () => {
    // Prepare a clean, isolated test database.
    await sequelize.sync({ force: true });
    await sessionStore.sync();

    // Create a test user.
    const passwordHash = await bcrypt.hash(
      'TestPassword123!',
      10
    );

    const user = await User.create({
      username: 'dataset_tester',
      email: 'dataset_tester@example.com',
      passwordHash,
      role: 'analyst',
    });

    // Create a test dataset.
    testDataset = await Dataset.create({
      name: 'Dataset Integration Test',
      description: 'Dataset created for automated tests.',
      source: 'Test source',
      recordCount: 4,
      status: 'ready',
      createdBy: user.id,
    });

    // Create four predictable test records.
    await DataRecord.bulkCreate([
      {
        datasetId: testDataset.id,
        timestamp: new Date('2026-01-01T00:00:00Z'),
        category: 'Electronics',
        region: 'North',
        value: 100,
      },
      {
        datasetId: testDataset.id,
        timestamp: new Date('2026-01-02T00:00:00Z'),
        category: 'Electronics',
        region: 'South',
        value: 200,
      },
      {
        datasetId: testDataset.id,
        timestamp: new Date('2026-01-03T00:00:00Z'),
        category: 'Furniture',
        region: 'North',
        value: 300,
      },
      {
        datasetId: testDataset.id,
        timestamp: new Date('2026-01-04T00:00:00Z'),
        category: 'Electronics',
        region: 'North',
        value: 400,
      },
    ]);

    // Log in so the agent can access protected endpoints.
    await agent
      .post('/api/auth/login')
      .send({
        username: 'dataset_tester',
        password: 'TestPassword123!',
      });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('should reject dataset access without authentication', async () => {
    const response = await request(app)
      .get('/api/datasets');

    expect(response.status).toBe(401);
  });

  it('should return the available datasets', async () => {
    const response = await agent
      .get('/api/datasets');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.datasets[0].name).toBe(
      'Dataset Integration Test'
    );
  });

  it('should filter records by category', async () => {
    const response = await agent
      .get(`/api/datasets/${testDataset.id}/records?category=Electronics`);

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(3);
    expect(
      response.body.records.every(
        (record) => record.category === 'Electronics'
      )
    ).toBe(true);
  });

  it('should filter records by category and region', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records?category=Electronics&region=North`
      );

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(2);

    expect(
      response.body.records.every(
        (record) =>
          record.category === 'Electronics' &&
          record.region === 'North'
      )
    ).toBe(true);
  });

  it('should paginate and sort records by value', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records?page=1&limit=2&sortBy=value&sortOrder=DESC`
      );

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(4);
    expect(response.body.page).toBe(1);
    expect(response.body.limit).toBe(2);
    expect(response.body.totalPages).toBe(2);
    expect(response.body.records).toHaveLength(2);

    expect(
      response.body.records.map((record) => Number(record.value))
    ).toEqual([400, 300]);
  });

  it('should return correct category aggregations', async () => {
    const response = await agent
      .get(`/api/datasets/${testDataset.id}/aggregations`);

    expect(response.status).toBe(200);
    expect(response.body.aggregations).toHaveLength(2);

    const electronics = response.body.aggregations.find(
      (item) => item.category === 'Electronics'
    );

    expect(Number(electronics.recordCount)).toBe(3);
    expect(Number(electronics.totalValue)).toBe(700);
  });

  it('should return distinct filter values', async () => {
    const response = await agent
      .get(`/api/datasets/${testDataset.id}/filters`);

    expect(response.status).toBe(200);
    expect(response.body.categories).toEqual(
      [...response.body.categories].sort()
    );
    expect(response.body.categories).toContain('Electronics');
    expect(response.body.regions).toContain('North');
    expect(new Set(response.body.regions).size).toBe(
      response.body.regions.length
    );
  });

  it('should reject filter values without authentication', async () => {
    const response = await request(app)
      .get(`/api/datasets/${testDataset.id}/filters`);

    expect(response.status).toBe(401);
  });

  it('should group aggregations by region', async () => {
    const response = await agent
      .get(`/api/datasets/${testDataset.id}/aggregations?groupBy=region`);

    expect(response.status).toBe(200);
    expect(response.body.groupBy).toBe('region');

    const north = response.body.aggregations.find(
      (item) => item.label === 'North'
    );
    const south = response.body.aggregations.find(
      (item) => item.label === 'South'
    );

    expect(Number(north.recordCount)).toBe(3);
    expect(Number(north.totalValue)).toBe(800);
    expect(Number(south.recordCount)).toBe(1);
  });

  it('should apply filters to aggregations', async () => {
    const response = await agent.get(
      `/api/datasets/${testDataset.id}/aggregations` +
        '?groupBy=region&category=Electronics'
    );

    expect(response.status).toBe(200);
    expect(response.body.filters.category).toBe('Electronics');

    const total = response.body.aggregations.reduce(
      (sum, item) => sum + Number(item.recordCount),
      0
    );

    expect(total).toBe(3);
  });

  it('should group aggregations by month in chronological order', async () => {
    const extra = await DataRecord.create({
      datasetId: testDataset.id,
      timestamp: new Date('2026-02-10T12:00:00Z'),
      category: 'Furniture',
      region: 'West',
      value: 50,
    });

    try {
      const response = await agent.get(
        `/api/datasets/${testDataset.id}/aggregations?groupBy=month`
      );

      expect(response.status).toBe(200);
      expect(
        response.body.aggregations.map((item) => item.label)
      ).toEqual(['2026-01', '2026-02']);
      expect(Number(response.body.aggregations[0].recordCount)).toBe(4);
      expect(Number(response.body.aggregations[1].totalValue)).toBe(50);
    } finally {
      await extra.destroy();
    }
  });

  it('should reject an invalid aggregation grouping', async () => {
    const response = await agent.get(
      `/api/datasets/${testDataset.id}/aggregations?groupBy=password`
    );

    expect(response.status).toBe(400);
  });

  it('should reject repeated filter parameters in aggregations', async () => {
    const response = await agent.get(
      `/api/datasets/${testDataset.id}/aggregations?category=a&category=b`
    );

    expect(response.status).toBe(400);
  });

  it('should download record values as little-endian doubles', async () => {
    const response = await agent
      .get(`/api/datasets/${testDataset.id}/values`)
      .buffer(true)
      .parse(binaryParser);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain(
      'application/octet-stream'
    );
    expect(response.headers['x-record-count']).toBe('4');
    expect(response.body.length).toBe(4 * 8);
    expect(readDoubles(response.body)).toEqual([100, 200, 300, 400]);
  });

  it('should apply filters to the binary value download', async () => {
    const response = await agent
      .get(`/api/datasets/${testDataset.id}/values?category=Furniture`)
      .buffer(true)
      .parse(binaryParser);

    expect(response.status).toBe(200);
    expect(readDoubles(response.body)).toEqual([300]);
  });

  it('should protect and validate the binary value download', async () => {
    const anonymous = await request(app)
      .get(`/api/datasets/${testDataset.id}/values`);
    const invalid = await agent.get('/api/datasets/abc/values');
    const missing = await agent.get('/api/datasets/999999/values');
    const repeated = await agent
      .get(`/api/datasets/${testDataset.id}/values?region=a&region=b`);

    expect(anonymous.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(missing.status).toBe(404);
    expect(repeated.status).toBe(400);
  });

  it('should reject an invalid dataset ID', async () => {
    const response = await agent
      .get('/api/datasets/abc/records');

    expect(response.status).toBe(400);
  });

  it('should reject invalid pagination parameters', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records?page=0&limit=500`
      );

    expect(response.status).toBe(400);
  });

  it('should reject an invalid sorting field', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records?sortBy=password`
      );

    expect(response.status).toBe(400);
  });
});
