import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Runs only the independent QA cases, against the repository's concrete APIs.
export default defineConfig({
  resolve: {
    alias: {
      'happy-dom': fileURLToPath(new URL('../../apps/extension/node_modules/happy-dom/lib/index.js', import.meta.url)),
    },
  },
  test: {
    include: ['tests/poc/**/*.test.ts'],
    environment: 'node',
  },
});
