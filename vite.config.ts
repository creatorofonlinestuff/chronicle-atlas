import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Chronicle Atlas ships MapLibre GL plus the full simulation registry in one
  // offline-first bundle. The gzip payload (~630 kB) is deliberate; the default
  // 500 kB raw-chunk warning is not actionable without splitting the map.
  build: { chunkSizeWarningLimit: 2200 },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.test.{ts,tsx}'],
    testTimeout: 45000,
  },
});
