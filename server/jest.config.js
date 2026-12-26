module.exports = {
  testEnvironment: 'node',
  testTimeout: 15_000, // longer than waitUntil, so a failure says what it was waiting for
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
};
