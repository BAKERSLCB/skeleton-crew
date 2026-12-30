import { defineConfig } from 'vitest/config';

// Keep opt-in studies out of the voyage and the public Pages artifact.
export default defineConfig(({ mode }) => mode === 'ink' ? {
  base: './',
  build: {
    outDir: 'work/ink-preview',
    rollupOptions: { input: { views: 'views.html', shot: 'shot.html', explore: 'explore.html', horizon: 'horizon.html', fleet: 'fleet.html' } },
  },
} : { base: '/skeleton-crew/', test: { setupFiles: 'src/test-setup.ts', testTimeout: 30_000 } });
