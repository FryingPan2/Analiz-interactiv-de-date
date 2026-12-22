import { apiFetch } from './http.js';

export function login(username, password) {
  return apiFetch('/auth/login', {
    method: 'POST',
    body: { username, password },
  });
}

export function register(username, email, password) {
  return apiFetch('/auth/register', {
    method: 'POST',
    body: { username, email, password },
  });
}

export function logout() {
  return apiFetch('/auth/logout', { method: 'POST' });
}

export function fetchCurrentUser() {
  return apiFetch('/auth/me');
}
