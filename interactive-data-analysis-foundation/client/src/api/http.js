// Small wrapper around fetch used by every API call.
// Sends the session cookie, parses JSON and turns errors into ApiError.

export class ApiError extends Error {
  constructor(status, message, body = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

// Build a readable message from the different error shapes the server uses.
export function messageFromErrorBody(body, status) {
  if (body?.message) {
    return body.message;
  }

  // Zod validation errors: { error, details: [{ path, message }] }
  if (Array.isArray(body?.details) && body.details.length > 0) {
    return body.details
      .map((issue) => {
        const field = Array.isArray(issue.path) ? issue.path.join('.') : '';
        return field ? `${field}: ${issue.message}` : issue.message;
      })
      .join('; ');
  }

  return `Request failed (HTTP ${status}).`;
}

export async function apiFetch(path, { method = 'GET', body, signal } = {}) {
  const options = {
    method,
    credentials: 'include',
    signal,
    headers: {},
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`/api${path}`, options);

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Empty or non-JSON response.
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      messageFromErrorBody(data, response.status),
      data
    );
  }

  return data;
}
