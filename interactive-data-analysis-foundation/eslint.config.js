import js from '@eslint/js';

export default [
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        document: 'readonly',
        window: 'readonly',
        self: 'readonly',
        performance: 'readonly',
        setTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        clearTimeout: 'readonly',
        AbortController: 'readonly',
        URLSearchParams: 'readonly',
        URL: 'readonly',
        Worker: 'readonly',
        Blob: 'readonly',
        globalThis: 'readonly',
        navigator: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        PerformanceObserver: 'readonly',
        DOMException: 'readonly',
        Buffer: 'readonly'
      }
    },
    rules: {
      // Components used only in JSX (<Link />) are not detected without a
      // React plugin, so capitalised names are not reported as unused.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z]' }]
    }
  },
  {
    // k6 scripts run in k6's own runtime, which provides these globals.
    files: ['tests/load/**/*.js'],
    languageOptions: {
      globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly' }
    }
  },
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**']
  }
];
