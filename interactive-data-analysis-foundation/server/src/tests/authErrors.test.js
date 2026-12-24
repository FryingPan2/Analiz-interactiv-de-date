import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';

import app, { sessionStore } from '../app.js';
import { sequelize } from '../db.js';
import { User } from '../models/index.js';

const PASSWORD = 'TestPassword123!';

describe('Authentication: conflicts and failures', () => {
  beforeAll(async () => {
    await sequelize.sync({ force: true });
    await sessionStore.sync();

    await User.create({
      username: 'existing_user',
      email: 'existing@example.com',
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      role: 'analyst',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  const registration = (overrides = {}) => ({
    username: 'fresh_user',
    email: 'fresh@example.com',
    password: 'FreshPassword123!',
    ...overrides,
  });

  it('refuses a username that is already registered (409)', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(registration({ username: 'existing_user' }));

    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/username/i);
  });

  it('refuses an email that is already registered (409)', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(registration({ email: 'existing@example.com' }));

    expect(response.status).toBe(409);
    expect(response.body.message).toMatch(/email/i);
  });

  it('turns a database uniqueness violation (two simultaneous sign-ups) into 409', async () => {
    const error = new Error('UNIQUE constraint failed');
    error.name = 'SequelizeUniqueConstraintError';
    vi.spyOn(User, 'create').mockRejectedValue(error);

    const response = await request(app).post('/api/auth/register').send(registration());

    expect(response.status).toBe(409);
  });

  it('answers 500 without details when registration fails unexpectedly', async () => {
    vi.spyOn(User, 'create').mockRejectedValue(new Error('disk is on fire'));

    const response = await request(app).post('/api/auth/register').send(registration());

    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('disk is on fire');
  });

  it('rejects a login body with missing fields (400)', async () => {
    const response = await request(app).post('/api/auth/login').send({ username: 'existing_user' });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Validation Error');
  });

  it('answers 500 when the user lookup fails during login', async () => {
    vi.spyOn(User, 'findOne').mockRejectedValue(new Error('database unavailable'));

    const response = await request(app)
      .post('/api/auth/login')
      .send({ username: 'existing_user', password: PASSWORD });

    expect(response.status).toBe(500);
  });

  it('answers 500 when the session cannot be regenerated at login', async () => {
    vi.spyOn(sessionStore, 'destroy').mockImplementation((sid, callback) => callback(new Error('store down')));

    const agent = request.agent(app);
    const response = await agent.post('/api/auth/login').send({ username: 'existing_user', password: PASSWORD });

    expect(response.status).toBe(500);
  });

  it('answers 500 when the new session cannot be saved at login', async () => {
    vi.spyOn(sessionStore, 'set').mockImplementation((sid, session, callback) => callback(new Error('store down')));

    const response = await request(app)
      .post('/api/auth/login')
      .send({ username: 'existing_user', password: PASSWORD });

    expect(response.status).toBe(500);
  });

  it('answers 500 when the session cannot be destroyed at logout', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'existing_user', password: PASSWORD });

    vi.spyOn(sessionStore, 'destroy').mockImplementation((sid, callback) => callback(new Error('store down')));

    const response = await agent.post('/api/auth/logout');

    expect(response.status).toBe(500);
  });

  it('passes an unexpected database error from the auth middleware to the error handler', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'existing_user', password: PASSWORD });

    vi.spyOn(User, 'findByPk').mockRejectedValue(new Error('database unavailable'));

    const response = await agent.get('/api/auth/me');

    expect(response.status).toBe(500);
    expect(response.body.message).toBe('An unexpected server error occurred.');
  });
});
