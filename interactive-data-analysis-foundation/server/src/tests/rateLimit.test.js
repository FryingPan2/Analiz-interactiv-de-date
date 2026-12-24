import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';

import { createRateLimiter } from '../middleware/rateLimit.js';

function buildApp(options) {
  const app = express();
  app.use(express.json());
  app.post('/login', createRateLimiter(options), (req, res) => {
    res.status(req.body.password === 'right' ? 200 : 401).json({});
  });
  return app;
}

describe('Rate limiter', () => {
  it('blocks the attempt after the limit and answers with a JSON 429', async () => {
    const app = buildApp({ windowMs: 60_000, limit: 3 });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await request(app).post('/login').send({ password: 'wrong' })).status).toBe(401);
    }

    const blocked = await request(app).post('/login').send({ password: 'wrong' });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('Too Many Requests');
    expect(blocked.headers['ratelimit']).toBeDefined();
  });

  it('does not count successful requests when asked not to', async () => {
    const app = buildApp({ windowMs: 60_000, limit: 2, skipSuccessfulRequests: true });

    for (let attempt = 0; attempt < 6; attempt += 1) {
      expect((await request(app).post('/login').send({ password: 'right' })).status).toBe(200);
    }

    await request(app).post('/login').send({ password: 'wrong' });
    await request(app).post('/login').send({ password: 'wrong' });

    expect((await request(app).post('/login').send({ password: 'right' })).status).toBe(429);
  });
});
