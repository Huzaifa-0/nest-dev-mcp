import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    // Many tests start real processes, which takes seconds on a busy machine.
    testTimeout: 20_000,
  },
});
