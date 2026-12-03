
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';

describe('API Integration Tests', () => {
  it('should return a successful health check', async () => {
    const response = await request(app)
      .get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  it('should return 404 for an unknown route', async () => {
    const response = await request(app)
      .get('/api/this-route-does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('Not Found');
  });
});
