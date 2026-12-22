import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, messageFromErrorBody } from './http.js';

function mockFetch(status, body) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new Error('no body');
      return body;
    },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('apiFetch', () => {
  it('returns parsed JSON and sends the session cookie', async () => {
    mockFetch(200, { ok: true });

    const data = await apiFetch('/health');

    expect(data).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({ credentials: 'include', method: 'GET' })
    );
  });

  it('serialises the request body as JSON', async () => {
    mockFetch(200, {});

    await apiFetch('/auth/login', { method: 'POST', body: { a: 1 } });

    const options = fetch.mock.calls[0][1];
    expect(options.body).toBe('{"a":1}');
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  it('throws ApiError with the server message', async () => {
    mockFetch(401, { error: 'Unauthorized', message: 'Invalid credentials.' });

    await expect(apiFetch('/auth/me')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Invalid credentials.',
    });
  });

  it('throws ApiError even when the body is not JSON', async () => {
    mockFetch(500, undefined);

    const error = await apiFetch('/x').catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(500);
    expect(error.message).toContain('500');
  });
});

describe('messageFromErrorBody', () => {
  it('joins validation issues into one message', () => {
    const message = messageFromErrorBody(
      {
        details: [
          { path: ['password'], message: 'Too short' },
          { path: ['email'], message: 'Invalid email' },
        ],
      },
      400
    );

    expect(message).toBe('password: Too short; email: Invalid email');
  });
});
