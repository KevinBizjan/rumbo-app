import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';

export default [
  { ignores: ['frontend/dist/**', 'e2e/reporte/**', 'e2e/resultados/**'] },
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
  ...vue.configs['flat/recommended'].map((configuracion) => ({
    ...configuracion,
    files: ['frontend/src/**/*.{js,vue}'],
  })),
  {
    files: ['frontend/src/**/*.{js,vue}'],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/html-indent': 'off',
      'vue/html-closing-bracket-spacing': 'off',
    },
  },
  {
    files: ['frontend/tests-componentes/**/*.js', 'frontend/public/**/*.js'],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['k6/escenarios/**/*.js', 'k6/lib/**/*.js', 'k6/config.js'],
    languageOptions: {
      globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly', open: 'readonly' },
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
