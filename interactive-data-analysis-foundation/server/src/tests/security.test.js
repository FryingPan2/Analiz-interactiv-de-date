import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import { ensureConstraints } from '../db/constraints.js';
import { User, Dataset, DataRecord, SavedAnalysis } from '../models/index.js';

const PASSWORD = 'TestPassword123!';

let dataset;
let analystUser;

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

describe('Security', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });
    await sessionStore.sync();
    await ensureConstraints();

    analystUser = await makeUser('sec_analyst', 'analyst');
    await makeUser('sec_admin', 'admin');

    dataset = await Dataset.create({
      name: 'Security dataset',
      description: 'For security tests',
      source: 'test',
      recordCount: 3,
      status: 'ready',
      createdBy: analystUser.id,
    });

    await DataRecord.bulkCreate([
      { datasetId: dataset.id, timestamp: new Date('2026-01-10T10:00:00Z'), category: 'Food', region: 'North', value: 10 },
      { datasetId: dataset.id, timestamp: new Date('2026-02-10T10:00:00Z'), category: 'Sports', region: 'South', value: 20 },
      { datasetId: dataset.id, timestamp: new Date('2026-03-10T10:00:00Z'), category: 'Food', region: 'South', value: 30 },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  describe('Authentication is enforced on every protected endpoint', () => {
    const protectedEndpoints = [
      ['get', '/api/auth/me'],
      ['post', '/api/auth/logout'],
      ['get', '/api/admin/check'],
      ['get', '/api/datasets'],
      ['get', '/api/datasets/1/records'],
      ['get', '/api/datasets/1/values'],
      ['get', '/api/datasets/1/export.csv'],
      ['get', '/api/datasets/1/filters'],
      ['get', '/api/datasets/1/aggregations'],
      ['get', '/api/datasets/1/worker-data'],
      ['get', '/api/datasets/1/records/1/enrichment'],
      ['post', '/api/analyses'],
      ['get', '/api/analyses'],
      ['get', '/api/analyses/1'],
      ['patch', '/api/analyses/1'],
      ['delete', '/api/analyses/1'],
    ];

    it.each(protectedEndpoints)('%s %s returns 401 without a session', async (method, path) => {
      const response = await request(app)[method](path);

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Unauthorized');
    });

    it('rejects a forged session cookie', async () => {
      const response = await request(app)
        .get('/api/datasets')
        .set('Cookie', 'ida.sid=s%3Aforged-session-id.invalidsignature');

      expect(response.status).toBe(401);
    });
  });

  describe('Role-based authorization', () => {
    it('lets an administrator reach the admin endpoint', async () => {
      const admin = await loggedIn('sec_admin');
      const response = await admin.get('/api/admin/check');

      expect(response.status).toBe(200);
      expect(response.body.user.role).toBe('admin');
    });

    it('refuses an analyst on the admin endpoint with 403', async () => {
      const analyst = await loggedIn('sec_analyst');
      const response = await analyst.get('/api/admin/check');

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Forbidden');
    });

    it('does not let a client choose its own role when registering', async () => {
      const response = await request(app).post('/api/auth/register').send({
        username: 'wants_admin',
        email: 'wants_admin@example.com',
        password: 'SomePassword123!',
        role: 'admin',
        id: 9999,
      });

      expect(response.status).toBe(201);
      expect(response.body.user.role).toBe('analyst');

      const stored = await User.findOne({ where: { username: 'wants_admin' } });
      expect(stored.role).toBe('analyst');
      expect(stored.id).not.toBe(9999);
    });

    it('rejects a request that reaches requireRole without a user', async () => {
      const { requireRole } = await import('../middleware/auth.js');
      const json = vi.fn();
      const res = { status: vi.fn(() => ({ json })) };
      const next = vi.fn();

      requireRole('admin')({}, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('Passwords and sensitive data', () => {
    it('stores only a bcrypt hash, never the password', async () => {
      const stored = await User.findOne({ where: { username: 'sec_analyst' } });

      expect(stored.passwordHash).not.toContain(PASSWORD);
      expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(await bcrypt.compare(PASSWORD, stored.passwordHash)).toBe(true);
    });

    it('never returns password data from register, login or /me', async () => {
      const register = await request(app).post('/api/auth/register').send({
        username: 'leak_check',
        email: 'leak_check@example.com',
        password: 'LeakCheck123!',
      });
      const agent = request.agent(app);
      const login = await agent.post('/api/auth/login').send({ username: 'leak_check', password: 'LeakCheck123!' });
      const me = await agent.get('/api/auth/me');

      for (const response of [register, login, me]) {
        const text = JSON.stringify(response.body).toLowerCase();
        expect(text).not.toContain('passwordhash');
        expect(text).not.toContain('password');
        expect(text).not.toContain('$2b$');
      }
    });

    it('gives the same answer for an unknown user and a wrong password', async () => {
      const unknown = await request(app).post('/api/auth/login').send({ username: 'nobody_here', password: 'Whatever123!' });
      const wrong = await request(app).post('/api/auth/login').send({ username: 'sec_analyst', password: 'WrongPassword1!' });

      expect(unknown.status).toBe(401);
      expect(wrong.status).toBe(401);
      expect(unknown.body).toEqual(wrong.body);
    });
  });

  describe('Sessions and cookies', () => {
    it('sets an HttpOnly, SameSite=Lax session cookie', async () => {
      const response = await request(app).post('/api/auth/login').send({ username: 'sec_analyst', password: PASSWORD });
      const cookie = response.headers['set-cookie'].find((value) => value.startsWith('ida.sid='));

      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Max-Age=\d+|Expires=/i);
    });

    it('issues a new session identifier at login (no session fixation)', async () => {
      const agent = request.agent(app);

      // An anonymous request does not create a session (saveUninitialized: false).
      await agent.get('/api/health');
      const first = await agent.post('/api/auth/login').send({ username: 'sec_analyst', password: PASSWORD });
      const firstCookie = first.headers['set-cookie'].find((value) => value.startsWith('ida.sid='));

      const second = await agent.post('/api/auth/login').send({ username: 'sec_analyst', password: PASSWORD });
      const secondCookie = second.headers['set-cookie'].find((value) => value.startsWith('ida.sid='));

      expect(firstCookie.split(';')[0]).not.toBe(secondCookie.split(';')[0]);
    });

    it('invalidates the session on logout, even if the old cookie is replayed', async () => {
      const agent = request.agent(app);
      const login = await agent.post('/api/auth/login').send({ username: 'sec_analyst', password: PASSWORD });
      const oldCookie = login.headers['set-cookie'].find((value) => value.startsWith('ida.sid=')).split(';')[0];

      expect((await agent.post('/api/auth/logout')).status).toBe(200);
      expect((await agent.get('/api/auth/me')).status).toBe(401);

      const replay = await request(app).get('/api/auth/me').set('Cookie', oldCookie);
      expect(replay.status).toBe(401);
    });

    it('rejects a session whose user no longer exists', async () => {
      const temporary = await makeUser('temporary_user', 'analyst');
      const agent = await loggedIn('temporary_user');

      await temporary.destroy();

      const response = await agent.get('/api/auth/me');
      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/no longer valid/i);
    });
  });

  describe('Secure HTTP practices', () => {
    it('sends security headers and hides the framework', async () => {
      const response = await request(app).get('/api/health');

      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBeDefined();
      expect(response.headers['content-security-policy']).toBeDefined();
      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('allows only the configured client origin through CORS', async () => {
      const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
      const foreign = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');

      expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');
      // The header only ever names the configured origin, so a browser on another site is refused.
      expect(foreign.headers['access-control-allow-origin']).not.toBe('https://evil.example.com');
      expect(foreign.headers['access-control-allow-origin']).not.toBe('*');
    });

    it('answers malformed JSON with a clean 400', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"username": "broken", ');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Request Error');
      expect(JSON.stringify(response.body)).not.toMatch(/node_modules|\\n\s+at /);
      expect(response.body.stack).toBeUndefined();
    });

    it('rejects a request body larger than 1 MB with 413', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ username: 'sec_analyst', password: 'x'.repeat(1_200_000) });

      expect(response.status).toBe(413);
    });

    it('returns a generic message for unexpected errors, without internal details', async () => {
      const agent = await loggedIn('sec_analyst');
      vi.spyOn(Dataset, 'findAll').mockRejectedValue(new Error('SECRET internal SQL detail'));

      const response = await agent.get('/api/datasets');

      expect(response.status).toBe(500);
      expect(response.body.message).toBe('An unexpected server error occurred.');
      expect(JSON.stringify(response.body)).not.toContain('SECRET');
      expect(JSON.stringify(response.body)).not.toContain('stack');
    });
  });

  describe('Unknown datasets', () => {
    it.each(['records', 'filters', 'aggregations', 'values', 'export.csv', 'worker-data'])(
      'GET /api/datasets/:id/%s returns 404 for a dataset that does not exist',
      async (endpoint) => {
        const agent = await loggedIn('sec_analyst');
        const response = await agent.get(`/api/datasets/987654/${endpoint}`);

        expect(response.status).toBe(404);
        expect(response.body.error).toBe('Not Found');
      }
    );
  });

  describe('Database failures', () => {
    const datasetEndpoints = ['records', 'filters', 'aggregations', 'values', 'export.csv', 'worker-data'];

    it.each(datasetEndpoints)('GET /api/datasets/:id/%s hides the cause of a database failure', async (endpoint) => {
      const agent = await loggedIn('sec_analyst');
      vi.spyOn(Dataset, 'findByPk').mockRejectedValue(new Error('SECRET connection string'));

      const response = await agent.get(`/api/datasets/${dataset.id}/${endpoint}`);

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('SECRET');
    });

    it('hides the cause of a failure when reading one record enrichment', async () => {
      const agent = await loggedIn('sec_analyst');
      vi.spyOn(DataRecord, 'findOne').mockRejectedValue(new Error('SECRET connection string'));

      const response = await agent.get(`/api/datasets/${dataset.id}/records/1/enrichment`);

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('SECRET');
    });

    it.each([
      ['post', '/api/analyses', 'create'],
      ['get', '/api/analyses', 'findAndCountAll'],
      ['get', '/api/analyses/1', 'findByPk'],
      ['patch', '/api/analyses/1', 'findByPk'],
      ['delete', '/api/analyses/1', 'findByPk'],
    ])('%s %s hides the cause of a database failure', async (method, path, modelMethod) => {
      const agent = await loggedIn('sec_analyst');
      vi.spyOn(SavedAnalysis, modelMethod).mockRejectedValue(new Error('SECRET connection string'));
      vi.spyOn(Dataset, 'findByPk').mockResolvedValue(dataset);

      const response = await agent[method](path).send({
        datasetId: dataset.id,
        name: 'Failing analysis',
        configuration: { groupBy: 'region', metric: 'averageValue' },
      });

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('SECRET');
    });
  });

  describe('Input validation and injection', () => {
    it('treats an SQL fragment in a filter as a plain value', async () => {
      const agent = await loggedIn('sec_analyst');
      const response = await agent.get(`/api/datasets/${dataset.id}/records`).query({ category: "Food' OR '1'='1" });

      expect(response.status).toBe(200);
      expect(response.body.count).toBe(0);
    });

    it('refuses an unknown sort field instead of passing it to SQL', async () => {
      const agent = await loggedIn('sec_analyst');
      const response = await agent
        .get(`/api/datasets/${dataset.id}/records`)
        .query({ sortBy: 'value; DROP TABLE data_records;--' });

      expect(response.status).toBe(400);
      expect(await DataRecord.count()).toBe(3);
    });

    it('refuses a tampered cursor containing SQL', async () => {
      const agent = await loggedIn('sec_analyst');
      const cursor = Buffer.from(JSON.stringify({ v: "1); DROP TABLE data_records;--", id: 1 })).toString('base64url');
      const response = await agent
        .get(`/api/datasets/${dataset.id}/records`)
        .query({ sortBy: 'value', after: cursor });

      expect(response.status).toBe(400);
      expect(await DataRecord.count()).toBe(3);
    });

    it('does not authenticate with an SQL injection login', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ username: "sec_analyst' --", password: "' OR '1'='1" });

      expect(response.status).toBe(401);
    });

    it('rejects non-numeric, negative and overflowing identifiers', async () => {
      const agent = await loggedIn('sec_analyst');

      for (const id of ['abc', '-1', '0', '99999999999999999999']) {
        const response = await agent.get(`/api/datasets/${id}/records`);
        expect([400, 404]).toContain(response.status);
      }
    });

    it('rejects over-long or malformed registration fields', async () => {
      const longName = await request(app).post('/api/auth/register').send({
        username: 'a'.repeat(51),
        email: 'long@example.com',
        password: 'LongName123!',
      });
      const badEmail = await request(app).post('/api/auth/register').send({
        username: 'bad_email_user',
        email: 'not-an-email',
        password: 'BadEmail123!',
      });

      expect(longName.status).toBe(400);
      expect(badEmail.status).toBe(400);
    });

    it('stores script text as data and serves it as JSON with nosniff', async () => {
      const agent = await loggedIn('sec_analyst');
      const name = '<script>alert(1)</script>';

      const created = await agent.post('/api/analyses').send({
        datasetId: dataset.id,
        name,
        configuration: { groupBy: 'region', metric: 'averageValue' },
      });
      expect(created.status).toBe(201);

      const listed = await agent.get('/api/analyses');

      expect(listed.headers['content-type']).toMatch(/application\/json/);
      expect(listed.headers['x-content-type-options']).toBe('nosniff');
      expect(listed.body.analyses.some((analysis) => analysis.name === name)).toBe(true);
      await SavedAnalysis.destroy({ where: { name } });
    });
  });
});
