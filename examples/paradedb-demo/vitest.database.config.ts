import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/database/**/*.test.ts'],
    globalSetup: ['test/database/setup.ts'],
  },
});
