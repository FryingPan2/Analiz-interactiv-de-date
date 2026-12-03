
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
import { User } from '../models/index.js';

const agent = request.agent(app);

describe('Authentication Integration Tests', () => {
  beforeAll(async () => {
    // Prepare a clean, isolated test database.
    await sequelize.sync({ force: true });
    await sessionStore.sync();

    // Create a user for login tests.
    const passwordHash = await bcrypt.hash(
      'TestPassword123!',
      10
    );

    await User.create({
      username: 'login_tester',
      email: 'login_tester@example.com',
      passwordHash,
      role: 'analyst',
    });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('should register a new analyst account', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        username: 'new_tester',
        email: 'new_tester@example.com',
        password: 'NewPassword123!',
      });

    expect(response.status).toBe(201);
    expect(response.body.user.username).toBe('new_tester');
    expect(response.body.user.role).toBe('analyst');
  });

  it('should reject invalid registration details', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        username: 'ab',
        email: 'not-an-email',
        password: '123',
      });

    expect(response.status).toBe(400);
  });

  it('should reject an incorrect password', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        username: 'login_tester',
        password: 'WrongPassword123!',
      });

    expect(response.status).toBe(401);
  });

  it('should reject access to the profile when logged out', async () => {
    const response = await request(app)
      .get('/api/auth/me');

    expect(response.status).toBe(401);
  });

  it('should log in, access the profile, and log out', async () => {
    const loginResponse = await agent
      .post('/api/auth/login')
      .send({
        username: 'login_tester',
        password: 'TestPassword123!',
      });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.user.username).toBe('login_tester');

    const profileResponse = await agent
      .get('/api/auth/me');

    expect(profileResponse.status).toBe(200);
    expect(profileResponse.body.user.username).toBe('login_tester');

    const logoutResponse = await agent
      .post('/api/auth/logout');

    expect(logoutResponse.status).toBe(200);

    const profileAfterLogout = await agent
      .get('/api/auth/me');

    expect(profileAfterLogout.status).toBe(401);
  });
});

