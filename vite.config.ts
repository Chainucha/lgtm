import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src/web',
  resolve: { alias: { '@': join(import.meta.dirname, 'src/web') } },
  plugins: [react(), tailwindcss()],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  // Many tests run the real Git, Chrome or a site, which is slow while agents and other checks use the computer. With one file for each core they time each other out.
  test: { root: 'src', maxWorkers: 4, globalSetup: join(import.meta.dirname, 'scripts/one-temp-folder.ts'), environment: 'node', testTimeout: 30_000, hookTimeout: 30_000 },
});
