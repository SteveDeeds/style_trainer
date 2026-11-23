import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    files: ['src/**/*.js', 'tests/**/*.js', 'scripts/**/*.{js,mjs}', '*.config.js'],
    ...js.configs.recommended,
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'all', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/**/*.js', 'tests/ui.browser.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['tests/**/*.test.js', 'scripts/**/*.{js,mjs}', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
];
