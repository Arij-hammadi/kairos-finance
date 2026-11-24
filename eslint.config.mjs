// @ts-check
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import angular from 'angular-eslint';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  // Generated or non-JS code: never linted.
  globalIgnores([
    '**/dist/**',
    '**/.angular/**',
    '**/coverage/**',
    '**/node_modules/**',
    'services/**',
  ]),

  // All TypeScript: recommended JS + TS rules.
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.recommended],
    rules: {
      // Allow intentionally unused params/vars when prefixed with "_" (e.g. _req).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Type-only imports must be marked "type" (pairs with verbatimModuleSyntax).
      // Inline style keeps a single import per module: import { type A, b } from 'x'.
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'inline-type-imports' },
      ],
    },
  },

  // Node.js code (API, mock bank, shared package).
  {
    files: ['apps/api/**/*.ts', 'apps/mock-bank/**/*.ts', 'packages/**/*.ts'],
    languageOptions: { globals: globals.node },
  },

  // Angular TypeScript.
  {
    files: ['apps/web/**/*.ts'],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    languageOptions: { globals: globals.browser },
    rules: {
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'kai', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'kai', style: 'camelCase' },
      ],
    },
  },

  // Angular templates, including accessibility rules.
  {
    files: ['apps/web/**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },

  // Root JS config files (this file, commitlint config...).
  {
    files: ['**/*.{js,mjs}'],
    extends: [eslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
]);
