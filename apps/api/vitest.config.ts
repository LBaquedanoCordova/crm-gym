import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Tests unitarios del backend (ESM + decoradores NestJS).
 * unplugin-swc transpila con SWC emitiendo la metadata de decoradores que
 * usa la inyección de dependencias de Nest (equivalente a emitDecoratorMetadata).
 */
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    environment: 'node',
  },
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        target: 'es2023',
        keepClassNames: true,
      },
    }),
  ],
});
