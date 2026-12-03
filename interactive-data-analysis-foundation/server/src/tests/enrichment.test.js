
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

const agent = request.agent(app);

let testDataset;
let testRecord;

describe('Enrichment API Integration Tests', () => {
  beforeAll(async () => {
    // Prepare the isolated test database.
    await sequelize.sync({ force: true });
    await sessionStore.sync();

    // Create a test user.
    const passwordHash = await bcrypt.hash(
      'TestPassword123!',
      10
    );

    const user = await User.create({
      username: 'enrichment_tester',
      email: 'enrichment_tester@example.com',
      passwordHash,
      role: 'analyst',
    });

    // Create a test dataset.
    testDataset = await Dataset.create({
      name: 'Enrichment Test Dataset',
      description: 'Dataset for enrichment integration tests.',
      source: 'Test source',
      recordCount: 1,
      status: 'ready',
      createdBy: user.id,
    });

    // Create a test record.
    testRecord = await DataRecord.create({
      datasetId: testDataset.id,
      timestamp: new Date('2026-01-01T00:00:00Z'),
      category: 'Electronics',
      region: 'North',
      value: 8000,
    });

    // Log in to access the protected endpoint.
    await agent
      .post('/api/auth/login')
      .send({
        username: 'enrichment_tester',
        password: 'TestPassword123!',
      });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('should return enriched record information', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records/${testRecord.id}/enrichment`
      );

    expect(response.status).toBe(200);
    expect(response.body.enrichment.provider).toBe(
      'Local Enrichment Simulator'
    );
    expect(response.body.enrichment.categorySegment).toBe(
      'Technology'
    );
    expect(response.body.enrichment.regionalDemand).toBe(
      'High'
    );
    expect(response.body.enrichment.valueBand).toBe('High');
  });

  it('should return 503 when the simulated service fails', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records/${testRecord.id}/enrichment?scenario=failure`
      );

    expect(response.status).toBe(503);
    expect(response.body.error).toBe('Service Unavailable');
  });

  it('should return 504 when the simulated service times out', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records/${testRecord.id}/enrichment?scenario=timeout`
      );

    expect(response.status).toBe(504);
    expect(response.body.error).toBe('Gateway Timeout');
  });

  it('should reject an unsupported simulation scenario', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records/${testRecord.id}/enrichment?scenario=unknown`
      );

    expect(response.status).toBe(400);
  });

  it('should return 404 when the record does not exist', async () => {
    const response = await agent
      .get(
        `/api/datasets/${testDataset.id}/records/999999/enrichment`
      );

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('Not Found');
  });
});

