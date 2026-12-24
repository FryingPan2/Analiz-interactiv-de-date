import { defineConfig, devices } from '@playwright/test';

// The end-to-end tests start their own API and web server on separate ports, with a
// separate small database, so they never touch the development database or a running
// `npm run dev`.
const API_PORT = 3100;
const WEB_PORT = 5183;
const WEB_URL = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  // The tests share one database and create/delete saved analyses, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
  },

  projects: [
    {
      name: 'chromium',
      // Set PW_CHANNEL=chrome to use an installed Google Chrome instead of the
      // browser downloaded by `npx playwright install chromium`.
      use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined },
    },
  ],

  webServer: [
    {
      command: 'node server/src/seeders/e2e.js && node server/src/server.js',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_PORT),
        DATABASE_FILE: 'server/data/e2e-database.sqlite',
        CLIENT_ORIGIN: WEB_URL,
        SESSION_SECRET: 'e2e-only-secret',
      },
    },
    {
      command: `npm run dev --workspace client -- --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_PROXY_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
});
