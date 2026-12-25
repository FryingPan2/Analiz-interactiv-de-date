import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import { ensureConstraints } from '../db/constraints.js';
import { User, Dataset, DataRecord, SavedAnalysis } from '../models/index.js';
import {
  allowedTransitions,
  canDelete,
  canLoadRecords,
  canTransition,
} from '../services/datasetLifecycle.js';

const PASSWORD = 'TestPassword123!';

async function makeUser(username, role) {
  return User.create({
    username,
    email: `${username}@example.com`,
    passwordHash: await bcrypt.hash(PASSWORD, 10),
    role,
  });
}

async function loggedIn(username) {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/login').send({ username, password: PASSWORD });
  expect(response.status).toBe(200);
  return agent;
}

function sampleRecords(count, offset = 0) {
  return Array.from({ length: count }, (_, index) => ({
    timestamp: new Date(Date.UTC(2026, 0, 1 + ((index + offset) % 28))).toISOString(),
    category: index % 2 === 0 ? 'Food' : 'Sports',
    region: index % 3 === 0 ? 'North' : 'South',
    value: 10 + index,
  }));
}

describe('lifecycle rules (pure functions)', () => {
  it('allows only the documented transitions', () => {
    expect(allowedTransitions('pending')).toEqual(['processing']);
    expect(allowedTransitions('processing')).toEqual(['ready', 'failed']);
    expect(allowedTransitions('failed')).toEqual(['pending']);
    expect(allowedTransitions('ready')).toEqual([]);
    expect(allowedTransitions('unknown')).toEqual([]);
    expect(canTransition('pending', 'ready')).toBe(false);
    expect(canTransition('ready', 'pending')).toBe(false);
    expect(canTransition('failed', 'pending')).toBe(true);
  });

  it('loads records only when pending and deletes unless processing', () => {
    expect(canLoadRecords('pending')).toBe(true);
    expect(canLoadRecords('ready')).toBe(false);
    expect(canDelete('processing')).toBe(false);
    expect(canDelete('ready')).toBe(true);
  });
});

describe('Dataset lifecycle API', () => {
  let admin;
  let analyst;
  let adminUser;

  beforeAll(async () => {
    await sequelize.sync({ force: true });
    await sessionStore.sync();
    await ensureConstraints();

    adminUser = await makeUser('life_admin', 'admin');
    await makeUser('life_analyst', 'analyst');
    admin = await loggedIn('life_admin');
    analyst = await loggedIn('life_analyst');
  });

  afterAll(async () => {
    await sequelize.close();
  });

  async function createDataset(name = 'Lifecycle dataset') {
    const response = await admin.post('/api/datasets').send({ name });
    expect(response.status).toBe(201);
    return response.body.dataset;
  }

  describe('permissions', () => {
    it('requires a session', async () => {
      const response = await request(app).post('/api/datasets').send({ name: 'No session' });
      expect(response.status).toBe(401);
    });

    it('forbids analysts from every write operation', async () => {
      const dataset = await createDataset('Analyst cannot touch');
      const id = dataset.id;

      const calls = [
        analyst.post('/api/datasets').send({ name: 'Analyst dataset' }),
        analyst.post(`/api/datasets/${id}/records`).send({ records: sampleRecords(1) }),
        analyst.patch(`/api/datasets/${id}/status`).send({ status: 'processing' }),
        analyst.delete(`/api/datasets/${id}`),
      ];

      for (const response of await Promise.all(calls)) {
        expect(response.status).toBe(403);
      }

      expect(await Dataset.count({ where: { name: 'Analyst dataset' } })).toBe(0);
      expect((await Dataset.findByPk(id)).status).toBe('pending');
    });

    it('lets analysts read dataset details', async () => {
      const dataset = await createDataset('Readable');
      const response = await analyst.get(`/api/datasets/${dataset.id}`);

      expect(response.status).toBe(200);
      expect(response.body.dataset.name).toBe('Readable');
      expect(response.body.dataset.allowedTransitions).toEqual(['processing']);
    });
  });

  describe('create and read', () => {
    it('creates a pending, empty dataset owned by the admin', async () => {
      const response = await admin
        .post('/api/datasets')
        .send({ name: '  Sales 2026  ', description: 'Test', source: 'upload' });

      expect(response.status).toBe(201);
      expect(response.body.dataset).toMatchObject({
        name: 'Sales 2026',
        status: 'pending',
        recordCount: 0,
        source: 'upload',
      });

      const stored = await Dataset.findByPk(response.body.dataset.id);
      expect(stored.createdBy).toBe(adminUser.id);
    });

    it.each([
      [{}, 'missing name'],
      [{ name: 'x' }, 'name too short'],
      [{ name: 'a'.repeat(121) }, 'name too long'],
      [{ name: 'Valid name', status: 'ready' }, 'mass assignment of status'],
      [{ name: 'Valid name', createdBy: 99 }, 'mass assignment of owner'],
    ])('rejects invalid input: %j (%s)', async (body) => {
      const response = await admin.post('/api/datasets').send(body);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Error');
    });

    it('returns 400 for a malformed id and 404 for an unknown dataset', async () => {
      expect((await admin.get('/api/datasets/abc')).status).toBe(400);
      expect((await admin.get('/api/datasets/999999')).status).toBe(404);
    });
  });

  describe('loading records', () => {
    it('adds records and keeps recordCount in step', async () => {
      const dataset = await createDataset('Loading');

      const first = await admin
        .post(`/api/datasets/${dataset.id}/records`)
        .send({ records: sampleRecords(5) });
      const second = await admin
        .post(`/api/datasets/${dataset.id}/records`)
        .send({ records: sampleRecords(3, 5) });

      expect(first.status).toBe(201);
      expect(first.body.added).toBe(5);
      expect(second.body.dataset.recordCount).toBe(8);
      expect(await DataRecord.count({ where: { datasetId: dataset.id } })).toBe(8);
    });

    it.each([
      [{ records: [] }, 'empty list'],
      [{ records: sampleRecords(1001) }, 'more than 1000 records'],
      [{ records: [{ ...sampleRecords(1)[0], value: -1 }] }, 'negative value'],
      [{ records: [{ ...sampleRecords(1)[0], timestamp: 'yesterday' }] }, 'bad timestamp'],
      [{ records: [{ ...sampleRecords(1)[0], datasetId: 1 }] }, 'unknown field'],
      [{}, 'missing records'],
    ])('rejects %# (%s) and stores nothing', async (body) => {
      const dataset = await createDataset('Invalid load');
      const response = await admin.post(`/api/datasets/${dataset.id}/records`).send(body);

      expect(response.status).toBe(400);
      expect(await DataRecord.count({ where: { datasetId: dataset.id } })).toBe(0);
    });

    it('returns 404 for an unknown dataset', async () => {
      const response = await admin
        .post('/api/datasets/999999/records')
        .send({ records: sampleRecords(1) });
      expect(response.status).toBe(404);
    });

    it('refuses new records once the dataset is no longer pending', async () => {
      const dataset = await createDataset('Locked after start');
      await admin.post(`/api/datasets/${dataset.id}/records`).send({ records: sampleRecords(2) });
      await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' });

      const response = await admin
        .post(`/api/datasets/${dataset.id}/records`)
        .send({ records: sampleRecords(1) });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('DATASET_NOT_PENDING');
      expect(await DataRecord.count({ where: { datasetId: dataset.id } })).toBe(2);
    });
  });

  describe('state transitions', () => {
    async function pendingWithRecords(name, count = 3) {
      const dataset = await createDataset(name);
      await admin.post(`/api/datasets/${dataset.id}/records`).send({ records: sampleRecords(count) });
      return dataset;
    }

    it('walks pending -> processing -> ready', async () => {
      const dataset = await pendingWithRecords('Happy path');

      const processing = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: 'processing' });
      expect(processing.status).toBe(200);
      expect(processing.body.dataset.status).toBe('processing');
      expect(processing.body.dataset.allowedTransitions).toEqual(['ready', 'failed']);

      const ready = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: 'ready' });
      expect(ready.status).toBe(200);
      expect(ready.body.dataset).toMatchObject({ status: 'ready', recordCount: 3 });
      expect(ready.body.dataset.allowedTransitions).toEqual([]);
    });

    it('supports failure and retry: processing -> failed -> pending', async () => {
      const dataset = await pendingWithRecords('Retry');
      await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' });

      const failed = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: 'failed' });
      expect(failed.body.dataset.status).toBe('failed');

      const retry = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: 'pending' });
      expect(retry.status).toBe(200);
      expect(retry.body.dataset.status).toBe('pending');

      const more = await admin
        .post(`/api/datasets/${dataset.id}/records`)
        .send({ records: sampleRecords(2) });
      expect(more.status).toBe(201);
      expect(more.body.dataset.recordCount).toBe(5);
    });

    it.each([
      ['pending', 'ready'],
      ['pending', 'failed'],
      ['pending', 'pending'],
    ])('rejects %s -> %s and reports the allowed transitions', async (from, to) => {
      const dataset = await pendingWithRecords(`Illegal ${from}-${to}`);

      const response = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: to });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('INVALID_TRANSITION');
      expect(response.body.allowedTransitions).toEqual(['processing']);
      expect((await Dataset.findByPk(dataset.id)).status).toBe(from);
    });

    it('treats ready as terminal', async () => {
      const dataset = await pendingWithRecords('Terminal');
      await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' });
      await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'ready' });

      for (const status of ['pending', 'processing', 'failed', 'ready']) {
        const response = await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status });
        expect(response.status).toBe(409);
      }
    });

    it('refuses to process an empty dataset', async () => {
      const dataset = await createDataset('Empty');

      const response = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: 'processing' });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('DATASET_EMPTY');
      expect((await Dataset.findByPk(dataset.id)).status).toBe('pending');
    });

    it('uses the real row count, not a corrupted counter, when it becomes ready', async () => {
      const dataset = await pendingWithRecords('Counter repair', 4);
      await Dataset.update({ recordCount: 999 }, { where: { id: dataset.id } });

      await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' });
      const ready = await admin
        .patch(`/api/datasets/${dataset.id}/status`)
        .send({ status: 'ready' });

      expect(ready.body.dataset.recordCount).toBe(4);
    });

    it('lets only one of two concurrent identical transitions win', async () => {
      const dataset = await pendingWithRecords('Race');

      const responses = await Promise.all([
        admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' }),
        admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' }),
      ]);

      const codes = responses.map((response) => response.status).sort();
      expect(codes).toEqual([200, 409]);
      expect((await Dataset.findByPk(dataset.id)).status).toBe('processing');
    });

    it.each([
      [{}, 'missing status'],
      [{ status: 'archived' }, 'unknown status'],
      [{ status: 'ready', recordCount: 5 }, 'extra field'],
    ])('rejects invalid body %j (%s)', async (body) => {
      const dataset = await createDataset('Bad body');
      const response = await admin.patch(`/api/datasets/${dataset.id}/status`).send(body);
      expect(response.status).toBe(400);
    });

    it('returns 404 and 400 for unknown or malformed ids', async () => {
      expect(
        (await admin.patch('/api/datasets/999999/status').send({ status: 'processing' })).status
      ).toBe(404);
      expect(
        (await admin.patch('/api/datasets/0/status').send({ status: 'processing' })).status
      ).toBe(400);
    });
  });

  describe('deleting', () => {
    it('deletes a dataset with its records and saved analyses', async () => {
      const dataset = await createDataset('To delete');
      await admin.post(`/api/datasets/${dataset.id}/records`).send({ records: sampleRecords(3) });
      await SavedAnalysis.create({
        name: 'Doomed analysis',
        configuration: { groupBy: 'category' },
        createdBy: adminUser.id,
        datasetId: dataset.id,
      });

      const response = await admin.delete(`/api/datasets/${dataset.id}`);

      expect(response.status).toBe(204);
      expect(await Dataset.findByPk(dataset.id)).toBeNull();
      expect(await DataRecord.count({ where: { datasetId: dataset.id } })).toBe(0);
      expect(await SavedAnalysis.count({ where: { datasetId: dataset.id } })).toBe(0);
    });

    it('refuses to delete a dataset that is being processed', async () => {
      const dataset = await createDataset('Busy');
      await admin.post(`/api/datasets/${dataset.id}/records`).send({ records: sampleRecords(2) });
      await admin.patch(`/api/datasets/${dataset.id}/status`).send({ status: 'processing' });

      const response = await admin.delete(`/api/datasets/${dataset.id}`);

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('DATASET_PROCESSING');
      expect(await Dataset.findByPk(dataset.id)).not.toBeNull();
    });

    it('returns 404 when the dataset no longer exists', async () => {
      const dataset = await createDataset('Twice');
      expect((await admin.delete(`/api/datasets/${dataset.id}`)).status).toBe(204);
      expect((await admin.delete(`/api/datasets/${dataset.id}`)).status).toBe(404);
    });
  });
});
