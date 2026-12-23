/** The verify-tests CI job: like stryker.config.json, but with every unit test instead of only the contract tests. */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.ts', related: false },
  concurrency: 2,
  timeoutMS: 10000,
  coverageAnalysis: 'perTest',
};
