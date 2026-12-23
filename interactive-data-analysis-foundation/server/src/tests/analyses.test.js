import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import { ensureConstraints } from '../db/constraints.js';
import { User, Dataset, SavedAnalysis } from '../models/index.js';

const alice = request.agent(app);
const bob = request.agent(app);
const admin = request.agent(app);

let dataset;
let otherDataset;

const validBody = (overrides = {}) => ({
  datasetId: dataset.id,
  name: 'Sales by region',
  configuration: { groupBy: 'region', metric: 'averageValue' },
  ...overrides,
});

async function makeUser(username, role) {
  return User.create({
    username,
    email: `${username}@example.com`,
    passwordHash: await bcrypt.hash('TestPassword123!', 10),
    role,
  });
}

async function login(agent, username) {
  const response = await agent
    .post('/api/auth/login')
    .send({ username, password: 'TestPassword123!' });

  expect(response.status).toBe(200);
}

describe('Saved analyses API', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });
    await sessionStore.sync();
    await ensureConstraints();

    const owner = await makeUser('analysis_alice', 'analyst');
    await makeUser('analysis_bob', 'analyst');
    await makeUser('analysis_admin', 'admin');

    dataset = await Dataset.create({
      name: 'Analyses dataset',
      description: 'For tests',
      source: 'test',
      recordCount: 0,
      status: 'ready',
      createdBy: owner.id,
    });

    otherDataset = await Dataset.create({
      name: 'Second dataset',
      description: 'For tests',
      source: 'test',
      recordCount: 0,
      status: 'ready',
      createdBy: owner.id,
    });

    await login(alice, 'analysis_alice');
    await login(bob, 'analysis_bob');
    await login(admin, 'analysis_admin');
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('requires authentication for every operation', async () => {
    const responses = await Promise.all([
      request(app).get('/api/analyses'),
      request(app).post('/api/analyses').send(validBody()),
      request(app).get('/api/analyses/1'),
      request(app).patch('/api/analyses/1').send({ name: 'x1' }),
      request(app).delete('/api/analyses/1'),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
    }
  });

  it('creates an analysis and fills in configuration defaults', async () => {
    const response = await alice.post('/api/analyses').send(validBody());

    expect(response.status).toBe(201);
    expect(response.body.analysis.name).toBe('Sales by region');
    expect(response.body.analysis.datasetName).toBe('Analyses dataset');
    expect(response.body.analysis.ownerUsername).toBe('analysis_alice');
    expect(response.body.analysis.configuration).toEqual({
      groupBy: 'region',
      metric: 'averageValue',
      view: 'chart',
      category: '',
      region: '',
      sortBy: 'timestamp',
      sortOrder: 'DESC',
      limit: 25,
    });
  });

  it('rejects a duplicate name for the same user (database constraint)', async () => {
    const response = await alice.post('/api/analyses').send(validBody());

    expect(response.status).toBe(409);
    expect(await SavedAnalysis.count({ where: { name: 'Sales by region' } })).toBe(1);
  });

  it('allows another user to use the same name', async () => {
    const response = await bob.post('/api/analyses').send(validBody());

    expect(response.status).toBe(201);
  });

  it('the unique constraint also holds below the API', async () => {
    const owner = await User.findOne({ where: { username: 'analysis_alice' } });

    await expect(
      SavedAnalysis.create({
        name: 'Sales by region',
        configuration: {},
        datasetId: dataset.id,
        createdBy: owner.id,
      })
    ).rejects.toThrow();
  });

  it.each([
    ['unknown grouping', { configuration: { groupBy: 'password' } }],
    ['unknown configuration key', { configuration: { groupBy: 'region', extra: 1 } }],
    ['limit out of range', { configuration: { limit: 1000 } }],
    ['too short name', { name: 'a' }],
    ['too long name', { name: 'x'.repeat(121) }],
    ['non-integer dataset', { datasetId: 'abc' }],
    ['unknown top-level field', { createdBy: 1 }],
  ])('rejects invalid input: %s', async (_label, overrides) => {
    const response = await alice.post('/api/analyses').send(validBody(overrides));

    expect(response.status).toBe(400);
  });

  it('rejects an analysis for a dataset that does not exist', async () => {
    const response = await alice
      .post('/api/analyses')
      .send(validBody({ datasetId: 999999, name: 'Missing dataset' }));

    expect(response.status).toBe(404);
  });

  it('lists only the caller\'s own analyses', async () => {
    const response = await alice.get('/api/analyses');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.analyses.every((item) => item.ownerUsername === 'analysis_alice')).toBe(true);
  });

  it('does not let an analyst list everyone\'s analyses', async () => {
    const response = await alice.get('/api/analyses?scope=all');

    expect(response.status).toBe(403);
  });

  it('lets an administrator list all analyses', async () => {
    const response = await admin.get('/api/analyses?scope=all');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(2);
    const owners = response.body.analyses.map((item) => item.ownerUsername).sort();
    expect(owners).toEqual(['analysis_alice', 'analysis_bob']);
  });

  it('does not expose private user data', async () => {
    const response = await admin.get('/api/analyses?scope=all');
    const text = JSON.stringify(response.body);

    expect(text).not.toContain('passwordHash');
    expect(text).not.toContain('@example.com');
  });

  it('paginates and filters by dataset', async () => {
    for (const name of ['Second', 'Third']) {
      const response = await alice
        .post('/api/analyses')
        .send(validBody({ name, datasetId: otherDataset.id }));
      expect(response.status).toBe(201);
    }

    const firstPage = await alice.get('/api/analyses?limit=2&page=1');
    const secondPage = await alice.get('/api/analyses?limit=2&page=2');
    const filtered = await alice.get(`/api/analyses?datasetId=${otherDataset.id}`);

    expect(firstPage.body.count).toBe(3);
    expect(firstPage.body.totalPages).toBe(2);
    expect(firstPage.body.analyses).toHaveLength(2);
    expect(secondPage.body.analyses).toHaveLength(1);

    const ids = [...firstPage.body.analyses, ...secondPage.body.analyses].map((item) => item.id);
    expect(new Set(ids).size).toBe(3);

    expect(filtered.body.count).toBe(2);
  });

  it('rejects invalid list parameters', async () => {
    expect((await alice.get('/api/analyses?page=0')).status).toBe(400);
    expect((await alice.get('/api/analyses?limit=1000')).status).toBe(400);
    expect((await alice.get('/api/analyses?scope=everything')).status).toBe(400);
  });

  it('hides other users\' analyses from analysts (404, not 403)', async () => {
    const aliceItem = await SavedAnalysis.findOne({ where: { name: 'Second' } });

    const read = await bob.get(`/api/analyses/${aliceItem.id}`);
    const update = await bob.patch(`/api/analyses/${aliceItem.id}`).send({ name: 'Hijacked' });
    const remove = await bob.delete(`/api/analyses/${aliceItem.id}`);

    expect(read.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);

    const unchanged = await SavedAnalysis.findByPk(aliceItem.id);
    expect(unchanged.name).toBe('Second');
  });

  it('lets the owner read and rename an analysis', async () => {
    const item = await SavedAnalysis.findOne({ where: { name: 'Third' } });

    const read = await alice.get(`/api/analyses/${item.id}`);
    const update = await alice
      .patch(`/api/analyses/${item.id}`)
      .send({ name: 'Third renamed', configuration: { groupBy: 'month', view: 'table' } });

    expect(read.status).toBe(200);
    expect(update.status).toBe(200);
    expect(update.body.analysis.name).toBe('Third renamed');
    expect(update.body.analysis.configuration.groupBy).toBe('month');
  });

  it('rejects renaming to a name the owner already uses', async () => {
    const item = await SavedAnalysis.findOne({ where: { name: 'Third renamed' } });

    const response = await alice.patch(`/api/analyses/${item.id}`).send({ name: 'Second' });

    expect(response.status).toBe(409);
  });

  it('rejects an empty or invalid update', async () => {
    const item = await SavedAnalysis.findOne({ where: { name: 'Second' } });

    expect((await alice.patch(`/api/analyses/${item.id}`).send({})).status).toBe(400);
    expect((await alice.patch(`/api/analyses/${item.id}`).send({ createdBy: 2 })).status).toBe(400);
  });

  it('lets an administrator read but not edit someone else\'s analysis', async () => {
    const item = await SavedAnalysis.findOne({ where: { name: 'Second' } });

    const read = await admin.get(`/api/analyses/${item.id}`);
    const update = await admin.patch(`/api/analyses/${item.id}`).send({ name: 'By admin' });

    expect(read.status).toBe(200);
    expect(update.status).toBe(403);
  });

  it('rejects an invalid analysis id', async () => {
    expect((await alice.get('/api/analyses/abc')).status).toBe(400);
    expect((await alice.get('/api/analyses/999999')).status).toBe(404);
  });

  it('lets the owner delete an analysis; a repeated delete returns 404', async () => {
    const item = await SavedAnalysis.findOne({ where: { name: 'Second' } });

    const first = await alice.delete(`/api/analyses/${item.id}`);
    const second = await alice.delete(`/api/analyses/${item.id}`);

    expect(first.status).toBe(204);
    expect(second.status).toBe(404);
  });

  it('lets an administrator delete any analysis', async () => {
    const item = await SavedAnalysis.findOne({ where: { name: 'Third renamed' } });

    const response = await admin.delete(`/api/analyses/${item.id}`);

    expect(response.status).toBe(204);
    expect(await SavedAnalysis.findByPk(item.id)).toBeNull();
  });
});
