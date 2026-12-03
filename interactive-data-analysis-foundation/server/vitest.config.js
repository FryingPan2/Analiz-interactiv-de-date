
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
        'src/seeders/**',
      ],
      reporter: ['text', 'html'],
    },
  },
});
