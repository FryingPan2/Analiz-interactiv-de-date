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
    ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**']
  }
];
