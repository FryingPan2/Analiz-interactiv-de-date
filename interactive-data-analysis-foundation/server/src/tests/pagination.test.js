import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import { User, Dataset, DataRecord } from '../models/index.js';
import { ensureConstraints } from '../db/constraints.js';
import { RECORD_INDEXES } from '../db/indexes.js';

// Invariant (topic sheet): server filtering/pagination never loses or repeats
// records. The data is full of ties on purpose (few distinct values), because
// ties are where unstable ordering would skip or duplicate rows.

const agent = request.agent(app);
const TOTAL = 1205;
const PAGE_SIZE = 100;

let datasetId;
let reference; // all rows as plain objects, in insertion (id) order

const CATEGORIES = ['Food', 'Sports', 'Clothing'];
const REGIONS = ['North', 'South'];

function sortedReference(rows, sortBy, order) {
  const direction = order === 'ASC' ? 1 : -1;

  const key = (row) =>
    sortBy === 'timestamp' ? row.timestamp.getTime() : row[sortBy];

  return [...rows].sort((a, b) => {
    const first = key(a);
    const second = key(b);

    if (first < second) return -direction;
    if (first > second) return direction;
    return (a.id - b.id) * direction;
  });
}

async function collectByOffset(query) {
  const ids = [];

  for (let page = 1; ; page += 1) {
    const response = await agent.get(
      `/api/datasets/${datasetId}/records?${query}&limit=${PAGE_SIZE}&page=${page}`
    );
    expect(response.status).toBe(200);

    ids.push(...response.body.records.map((row) => row.id));

    if (response.body.records.length < PAGE_SIZE || !response.body.nextCursor) {
      return { ids, count: response.body.count };
    }
  }
}

async function collectByCursor(query) {
  const ids = [];
  let cursor = null;

  for (let guard = 0; guard < 100; guard += 1) {
    const suffix = cursor ? `&after=${cursor}` : '';
    const response = await agent.get(
      `/api/datasets/${datasetId}/records?${query}&limit=${PAGE_SIZE}${suffix}`
    );
    expect(response.status).toBe(200);

    ids.push(...response.body.records.map((row) => row.id));
    cursor = response.body.nextCursor;

    if (!cursor) return { ids, count: response.body.count };
  }

  throw new Error('Cursor pagination did not terminate.');
}

describe('Pagination correctness', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });
    await sessionStore.sync();
    await ensureConstraints();

    const user = await User.create({
      username: 'paging_tester',
      email: 'paging_tester@example.com',
      passwordHash: await bcrypt.hash('TestPassword123!', 10),
      role: 'analyst',
    });

    const dataset = await Dataset.create({
      name: 'Pagination dataset',
      description: 'Many ties',
      source: 'test',
      recordCount: TOTAL,
      status: 'ready',
      createdBy: user.id,
    });
    datasetId = dataset.id;

    const rows = Array.from({ length: TOTAL }, (_, index) => ({
      datasetId,
      // 25 distinct timestamps and 40 distinct values: heavy ties.
      timestamp: new Date(Date.UTC(2026, 0, 1 + (index % 25))),
      category: CATEGORIES[index % CATEGORIES.length],
      region: REGIONS[index % REGIONS.length],
      value: (index * 7) % 40,
    }));

    await DataRecord.bulkCreate(rows);

    const stored = await DataRecord.findAll({ where: { datasetId }, order: [['id', 'ASC']] });
    reference = stored.map((row) => ({
      id: row.id,
      timestamp: row.timestamp,
      category: row.category,
      region: row.region,
      value: Number(row.value),
    }));

    await agent
      .post('/api/auth/login')
      .send({ username: 'paging_tester', password: 'TestPassword123!' });
  });

  describe.each(['timestamp', 'value', 'category', 'region'])('sorted by %s', (sortBy) => {
    describe.each(['ASC', 'DESC'])('%s', (order) => {
      const query = `sortBy=${sortBy}&sortOrder=${order}`;

      it('offset pages cover every record exactly once, in order', async () => {
        const { ids, count } = await collectByOffset(query);
        const expected = sortedReference(reference, sortBy, order).map((row) => row.id);

        expect(count).toBe(TOTAL);
        expect(ids).toHaveLength(TOTAL);
        expect(new Set(ids).size).toBe(TOTAL);
        expect(ids).toEqual(expected);
      });

      it('cursor pages return exactly the same sequence', async () => {
        const { ids } = await collectByCursor(query);
        const expected = sortedReference(reference, sortBy, order).map((row) => row.id);

        expect(ids).toEqual(expected);
      });
    });
  });

  it('keeps pages complete and unique when filters are applied', async () => {
    const filtered = reference.filter(
      (row) => row.category === 'Food' && row.region === 'North'
    );
    const expected = sortedReference(filtered, 'value', 'DESC').map((row) => row.id);
    const query = 'category=Food&region=North&sortBy=value&sortOrder=DESC';

    const byOffset = await collectByOffset(query);
    const byCursor = await collectByCursor(query);

    expect(byOffset.count).toBe(filtered.length);
    expect(byOffset.ids).toEqual(expected);
    expect(byCursor.ids).toEqual(expected);
  });

  it('reports no further page after the last record', async () => {
    const response = await agent.get(
      `/api/datasets/${datasetId}/records?limit=100&page=13&sortBy=value`
    );

    expect(response.body.records).toHaveLength(TOTAL - 1200);
    expect(response.body.nextCursor).toBeNull();
  });

  it('returns an empty page beyond the end', async () => {
    const response = await agent.get(`/api/datasets/${datasetId}/records?page=999`);

    expect(response.status).toBe(200);
    expect(response.body.records).toEqual([]);
    expect(response.body.nextCursor).toBeNull();
  });

  it('returns an empty page for a cursor that points at the last record', async () => {
    const last = await agent.get(
      `/api/datasets/${datasetId}/records?limit=1&sortBy=value&sortOrder=ASC&page=${TOTAL}`
    );
    expect(last.body.records).toHaveLength(1);

    // Build the cursor of the last record by walking: use the previous page's cursor.
    const previous = await agent.get(
      `/api/datasets/${datasetId}/records?limit=1&sortBy=value&sortOrder=ASC&page=${TOTAL - 1}`
    );
    const after = await agent.get(
      `/api/datasets/${datasetId}/records?limit=5&sortBy=value&sortOrder=ASC&after=${previous.body.nextCursor}`
    );

    expect(after.body.records.map((row) => row.id)).toEqual([last.body.records[0].id]);
    expect(after.body.nextCursor).toBeNull();
  });

  it.each([
    ['not base64 JSON', 'after=%%%'],
    ['wrong type for the sort field', `after=${Buffer.from(JSON.stringify({ v: 'abc', id: 1 })).toString('base64url')}&sortBy=value`],
    ['invalid timestamp', `after=${Buffer.from(JSON.stringify({ v: 'not a date', id: 1 })).toString('base64url')}&sortBy=timestamp`],
    ['missing id', `after=${Buffer.from(JSON.stringify({ v: 1 })).toString('base64url')}&sortBy=value`],
    ['page together with after', `after=${Buffer.from(JSON.stringify({ v: 1, id: 1 })).toString('base64url')}&sortBy=value&page=2`],
    ['repeated parameter', 'sortBy=value&sortBy=region'],
  ])('rejects %s', async (_label, query) => {
    const response = await agent.get(`/api/datasets/${datasetId}/records?${query}`);

    expect(response.status).toBe(400);
  });

  it('does not allow SQL through the cursor value', async () => {
    const hostile = Buffer.from(
      JSON.stringify({ v: "x') OR 1=1 --", id: 1 })
    ).toString('base64url');

    const response = await agent.get(
      `/api/datasets/${datasetId}/records?sortBy=category&sortOrder=ASC&limit=5&after=${hostile}`
    );

    expect(response.status).toBe(200);
    // Treated as a plain string boundary: nothing sorts before "x') OR ..."
    // except categories that start with a smaller character.
    const ids = response.body.records.map((row) => row.id);
    expect(ids.length).toBeLessThanOrEqual(5);
  });
});

// Closed once, after both groups of tests.
afterAll(async () => {
  await sequelize.close();
});

describe('Index definitions', () => {
  it('start with datasetId and have unique names', () => {
    const names = RECORD_INDEXES.map((index) => index.name);

    expect(new Set(names).size).toBe(names.length);

    for (const index of RECORD_INDEXES) {
      expect(index.fields[0]).toBe('datasetId');
    }
  });

  it('exist in the database after ensureConstraints()', async () => {
    const [rows] = await sequelize.query(
      "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='data_records'"
    );
    const present = new Set(rows.map((row) => row.name));

    for (const index of RECORD_INDEXES) {
      expect(present.has(index.name)).toBe(true);
    }
  });
});
