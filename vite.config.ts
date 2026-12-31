import { defineConfig } from 'vitest/config';

// Publish the original voyage and opt-in fleet preview; keep older studies out of the Pages artifact.
export default defineConfig(({ mode }) => mode === 'ink' ? {
  base: './',
  build: {
    outDir: 'work/ink-preview',
    rollupOptions: { input: { views: 'views.html', shot: 'shot.html', explore: 'explore.html', horizon: 'horizon.html', fleet: 'fleet.html' } },
  },
} : { base: '/skeleton-crew/', build: { rollupOptions: { input: ['index.html', 'fleet.html'] } }, test: { setupFiles: 'src/test-setup.ts', testTimeout: 30_000 } });
