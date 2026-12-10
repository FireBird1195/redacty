import { defineConfig } from 'vitest/config';

// Unit and integration tests run in Node (no browser), which is fast and lets
// us load our synthetic PDFs straight from disk.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
  },
});
