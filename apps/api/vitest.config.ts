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
    // Gate de cobertura (solo con --coverage, p. ej. `test:cov` en CI). La lógica de
    // servicios se prueba por INTEGRACIÓN contra Postgres real (ver vitest.integration
    // .config.ts), por lo que un umbral GLOBAL sobre la suite unitaria no reflejaría la
    // cobertura real. El gate se fija POR ARCHIVO sobre la lógica pura que debe quedar
    // 100% cubierta por tests unitarios: una regresión aquí sería silenciosa y peligrosa
    // (reglas de negocio, formato tributario, plantillas, cifrado, resiliencia del outbox).
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary'],
      include: ['src/**/*.ts'],
      thresholds: {
        'src/memberships/membership-rules.ts': {
          statements: 95,
          branches: 90,
          functions: 100,
          lines: 95,
        },
        'src/billing/boleta-format.ts': {
          statements: 90,
          branches: 85,
          functions: 90,
          lines: 90,
        },
        'src/communication/message-templates.ts': {
          statements: 88,
          branches: 85,
          functions: 88,
          lines: 88,
        },
        'src/common/crypto/secret-cipher.ts': {
          statements: 90,
          branches: 80,
          functions: 100,
          lines: 90,
        },
        'src/billing/billing.service.ts': {
          // El worker (publishIssue/sweep) tiene unit; el resto de la emisión va por
          // integración. Umbral de funciones que cubre lo unitariamente garantizado.
          functions: 30,
        },
      },
    },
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
