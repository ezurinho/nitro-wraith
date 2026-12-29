import globals from 'globals';

export default [
  {
    files: ['nitro-wraith.user.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.greasemonkey,
        unsafeWindow: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      // The bundle is one IIFE: a declaration nobody reads anymore is debt
      // or the residue of an extraction. no-undef does not see it; this rule does.
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
      // A loose identifier like `btn      });` parses and does nothing:
      // that is how twelve .focus() calls were lost. Short-circuit and ternary
      // expressions are still allowed; the no-op is not.
      'no-unused-expressions': ['error', {
        allowShortCircuit: true,
        allowTernary: true,
        allowTaggedTemplates: true,
      }],
    },
  },
  {
    files: ['tools/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      'no-undef': 'error',
    },
  },
  {
    files: ['tests/browsers/**/*.js'],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
];
