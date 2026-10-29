import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ['web/js/**/*.js'],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['services/*/src/dominio/**/*.js'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            regex: '^(?!\\.{1,2}/|node:crypto$)',
            message: 'El dominio solo importa archivos de dominio/ y node:crypto.',
          },
          {
            regex: '/infra/',
            message: 'El dominio no importa nada de infra/.',
          },
        ],
      }],
    },
  },
];
