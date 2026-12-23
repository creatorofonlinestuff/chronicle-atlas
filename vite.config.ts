import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // The map stack is code-split from the shell, so the initial chunk stays
  // under the 180 kB gzip budget enforced by npm run check:graph.
  build: { chunkSizeWarningLimit: 2200 },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.test.{ts,tsx}', 'tests/api/**/*.test.ts'],
    testTimeout: 45000,
  },
});
