import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Which other modules a module may use. There are no cycles, so each one can be understood without the ones above it. */
const MODULES = {
  events: [],
  idempotency: [],
  'rate-limiting': [],
  account: [],
  health: [],
  rules: [],
  holds: ['events', 'idempotency', 'rate-limiting'],
  waitlist: ['holds', 'events', 'rate-limiting'],
};

const TYPEORM = { regex: '^typeorm$', message: 'Only infrastructure/database knows TypeORM. Use Database or Tx.' };
const HTTP = { regex: '^express$|/http/', message: 'Only presentation knows HTTP. Throw a DomainError instead.' };
const layers = (names, message) => ({ regex: `/(${names})/`, message });

/** What each layer inside a module must not import. */
const LAYERS = {
  domain: [
    { regex: '^(@nestjs/|ioredis$|bullmq$)', message: 'The domain is plain TypeScript.' },
    layers('infrastructure|application|presentation', 'The domain does not know the other layers.'),
    HTTP,
  ],
  application: [layers('presentation', 'The controller calls the use case, not the other way round.'), HTTP],
  infrastructure: [layers('application|presentation', 'A repository only runs SQL. It is called by the layers above.'), HTTP],
  presentation: [],
};

const noImports = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns: [TYPEORM, ...patterns] }] });

const moduleRules = Object.entries(MODULES).flatMap(([name, allowed]) => {
  const others = Object.keys(MODULES).filter((other) => other !== name && !allowed.includes(other));
  const boundary = [
    { regex: `/(${others.join('|')})/`, message: `The ${name} module must not depend on this one (see MODULES in eslint.config.mjs).` },
    layers('worker', 'The worker uses the modules, not the other way round.'),
  ];
  return [
    { files: [`src/modules/${name}/**/*.ts`], rules: noImports(...boundary) },
    ...Object.entries(LAYERS).map(([layer, forbidden]) => ({
      files: [`src/modules/${name}/${layer}/**/*.ts`],
      rules: noImports(...boundary, ...forbidden),
    })),
  ];
});

/** Rules that find mistakes, for example a promise that nobody waits for. Nothing here is about formatting. */
export default defineConfig(
  { ignores: ['dist/', 'dist-tools/'] },
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Rows from SQL have no type, so these would report almost every query.
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      // A caught error is unknown, and our log lines print it as it is.
      '@typescript-eslint/restrict-template-expressions': 'off',
    },
  },
  // Rules for single folders.
  {
    files: ['src/**/*.ts', 'tools/**/*.ts'],
    ignores: ['src/config/config.ts'],
    rules: { 'no-restricted-properties': ['error', { object: 'process', property: 'env', message: 'Read settings in src/config/config.ts.' }] },
  },
  // The layers. If one of these rules is in the way, the code is probably in the wrong file.
  { files: ['src/worker/**/*.ts'], rules: noImports(HTTP) },
  {
    files: ['src/common/**/*.ts', 'src/config/**/*.ts', 'src/infrastructure/**/*.ts'],
    ignores: ['src/infrastructure/database/**'],
    rules: noImports(layers('modules|worker', 'This is used by every module, so it must not know any of them.')),
  },
  ...moduleRules,
  {
    files: ['src/modules/**/*.ts', 'src/worker/**/*.ts'],
    ignores: ['src/modules/*/infrastructure/**', 'src/modules/health/**'],
    rules: {
      'no-restricted-syntax': ['error', { selector: "CallExpression[callee.property.name='query']", message: 'SQL belongs in a repository.' }],
    },
  },
  {
    files: ['src/modules/*/infrastructure/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.property.name=/^(transaction|snapshot)$/]", message: 'The use case opens the transaction and passes it in.' },
      ],
    },
  },
  // The tests and the load script read answers and rows of any shape.
  { files: ['test/**/*.ts', 'tools/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
);
