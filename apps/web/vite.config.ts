/// <reference types="vitest/config" />
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, './src'),
      // Solo se importa el TIPO AppRouter (import type), no se empaqueta backend.
      '@crm-gym/api': resolve(import.meta.dirname, '../api/src/trpc/trpc.router.ts'),
    },
  },
  server: {
    host: true,
    port: 5173,
    // En contenedor (docker-compose) el HMR de Vite puede requerir polling en Windows.
    watch: { usePolling: process.env.CHOKIDAR_USEPOLLING === 'true' },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    // Los specs de `e2e/` los corre Playwright (pnpm test:e2e), no Vitest.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
});
