// Lint for the demo's own scripts. The shared effects (fx*.js) and the vendored libraries keep their own style.
// Run with: npx eslint docs tests
export default [
  { ignores: ['docs/fx*.js', 'docs/vendor/**'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2025, sourceType: 'module' },
    rules: {
      complexity: ['error', 15],
      'max-lines': ['error', 400],
      'max-lines-per-function': ['error', { max: 70, skipBlankLines: true, skipComments: true }],
      'no-dupe-keys': 'error',
      'no-empty': 'error',
      'no-self-assign': 'error',
      'no-shadow': 'error',
      'no-undef-init': 'error',
      'no-unreachable': 'error',
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
      'no-var': 'error',
      'one-var': ['error', 'never'],
      'prefer-const': ['error', { destructuring: 'all' }],
      eqeqeq: 'error',
    },
  },
  { files: ['tests/**'], rules: { 'max-lines-per-function': 'off' } },
];
