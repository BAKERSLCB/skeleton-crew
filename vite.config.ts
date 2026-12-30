import { defineConfig } from 'vite';

// Keep opt-in studies out of the voyage and the public Pages artifact.
export default defineConfig(({ mode }) => mode === 'ink' ? {
  base: './',
  build: {
    outDir: 'work/ink-preview',
    rollupOptions: { input: { views: 'views.html', shot: 'shot.html', explore: 'explore.html', horizon: 'horizon.html', fleet: 'fleet.html' } },
  },
} : { base: '/skeleton-crew/' });
