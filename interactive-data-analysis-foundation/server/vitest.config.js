import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
    testTimeout: 10000,

    // Run test files one at a time.
    fileParallelism: false,

    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: [
        'src/**/*.test.js',
        // Data generation and the DBP benchmark are developer tools, not request-handling code.
        'src/seeders/**',
        'src/benchmarks/**',
        // Process entry point: starts the HTTP listener and exits on failure.
        // Everything it calls (app, db, constraints) is covered.
        'src/server.js',
      ],
      reporter: ['text', 'html', 'json-summary'],
      reportsDirectory: './coverage',

      // The course requires at least 70% statements and 60% branches.
      thresholds: {
        statements: 70,
        branches: 60,
      },
    },
  },
});
