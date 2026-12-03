import http from 'k6/http';
import { check, sleep } from 'k6';

// Replace the placeholder URL/path after the API is implemented.
// Run: k6 run tests/load/baseline.js
export const options = {
  stages: [
    { duration: '1m', target: 10 },
    { duration: '2m', target: 25 },
    { duration: '2m', target: 50 },
    { duration: '1m', target: 0 }
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000']
  }
};

export default function () {
  const response = http.get('http://localhost:3000/api/health');
  check(response, { 'health endpoint responds': (r) => r.status === 200 });
  sleep(1);
}
