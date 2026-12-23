import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import { User, Dataset, DataRecord } from '../models/index.js';

const agent = request.agent(app);
let dataset;

function textParser(res, callback) {
  let text = '';
  res.setEncoding('utf8');
  res.on('data', (chunk) => {
    text += chunk;
  });
  res.on('end', () => callback(null, text));
}

function getCsv(url) {
  return agent.get(url).buffer(true).parse(textParser);
}

describe('CSV export', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });
    await sessionStore.sync();

    const user = await User.create({
      username: 'csv_tester',
      email: 'csv_tester@example.com',
      passwordHash: await bcrypt.hash('TestPassword123!', 10),
      role: 'analyst',
    });

    dataset = await Dataset.create({
      name: 'CSV dataset',
      description: 'For tests',
      source: 'test',
      recordCount: 0,
      status: 'ready',
      createdBy: user.id,
    });

    await DataRecord.bulkCreate([
      { datasetId: dataset.id, timestamp: new Date('2026-01-01T00:00:00Z'), category: 'Food', region: 'North', value: 10.5 },
      { datasetId: dataset.id, timestamp: new Date('2026-01-02T00:00:00Z'), category: 'Food', region: 'South', value: 20 },
      { datasetId: dataset.id, timestamp: new Date('2026-01-03T00:00:00Z'), category: '=cmd|calc', region: 'North', value: 30 },
      { datasetId: dataset.id, timestamp: new Date('2026-01-04T00:00:00Z'), category: 'Say "hi", ok', region: 'West', value: 40 },
    ]);

    await agent
      .post('/api/auth/login')
      .send({ username: 'csv_tester', password: 'TestPassword123!' });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('requires authentication', async () => {
    const response = await request(app).get(`/api/datasets/${dataset.id}/export.csv`);

    expect(response.status).toBe(401);
  });

  it('downloads all records with a header, CRLF lines and attachment headers', async () => {
    const response = await getCsv(`/api/datasets/${dataset.id}/export.csv`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.headers['content-disposition']).toContain('attachment');
    expect(response.headers['content-disposition']).toContain(`dataset-${dataset.id}-records.csv`);

    const lines = response.body.split('\r\n').filter(Boolean);

    expect(lines[0]).toBe('id,timestamp,category,region,value');
    expect(lines).toHaveLength(5);
    expect(lines[1]).toMatch(/^\d+,2026-01-01T00:00:00\.000Z,Food,North,10\.5$/);
  });

  it('escapes quotes and neutralises formulas in text fields', async () => {
    const response = await getCsv(`/api/datasets/${dataset.id}/export.csv`);

    expect(response.body).toContain("'=cmd|calc");
    expect(response.body).not.toMatch(/,=cmd/);
    expect(response.body).toContain('"Say ""hi"", ok"');
  });

  it('applies the category and region filters', async () => {
    const response = await getCsv(`/api/datasets/${dataset.id}/export.csv?category=Food&region=North`);
    const lines = response.body.split('\r\n').filter(Boolean);

    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('Food,North');
  });

  it('returns only the header when nothing matches', async () => {
    const response = await getCsv(`/api/datasets/${dataset.id}/export.csv?category=Nothing`);

    expect(response.status).toBe(200);
    expect(response.body).toBe('id,timestamp,category,region,value\r\n');
  });

  it('validates the request', async () => {
    const invalid = await agent.get('/api/datasets/abc/export.csv');
    const missing = await agent.get('/api/datasets/999999/export.csv');
    const repeated = await agent.get(`/api/datasets/${dataset.id}/export.csv?region=a&region=b`);

    expect(invalid.status).toBe(400);
    expect(missing.status).toBe(404);
    expect(repeated.status).toBe(400);
  });

  it('exports more rows than one batch without losing or repeating any', async () => {
    const rows = Array.from({ length: 5200 }, (_, index) => ({
      datasetId: dataset.id,
      timestamp: new Date('2026-02-01T00:00:00Z'),
      category: 'Bulk',
      region: 'East',
      value: index,
    }));
    await DataRecord.bulkCreate(rows);

    const response = await getCsv(`/api/datasets/${dataset.id}/export.csv?category=Bulk`);
    const lines = response.body.split('\r\n').filter(Boolean).slice(1);
    const ids = lines.map((line) => Number(line.split(',')[0]));

    expect(lines).toHaveLength(5200);
    expect(new Set(ids).size).toBe(5200);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
  });
});
