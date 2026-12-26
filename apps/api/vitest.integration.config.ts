import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Tests de integración contra una Postgres real (aislamiento por RLS).
 * Requieren migraciones aplicadas y los roles `app_user` (DATABASE_URL, sujeto
 * a RLS) y owner (DATABASE_MIGRATION_URL, BYPASSRLS para preparar datos).
 * Corren en un único proceso y en serie para no mezclar datos entre casos.
 */

// En local carga el `.env` de la raíz del monorepo para no exportar variables a
// mano. En CI el archivo no existe y las variables llegan del entorno del job.
try {
  process.loadEnvFile('../../.env');
} catch {
  // Sin .env (p. ej. CI): se usan las variables ya presentes en el entorno.
}

// Los tests de integración NO deben arrancar pg-boss (cron/colas): el patrón
// outbox se verifica invocando los handlers directamente. Forzamos el guard
// después de cargar el `.env` para que valga en local y en CI por igual.
process.env.JOBS_ENABLED = 'false';

// Clave de cifrado determinista para tests (NO productiva): el cifrado at-rest del
// token de WhatsApp/OSE (settings) la exige. Una clave ausente O vacía (p. ej.
// `ENCRYPTION_KEY=""` heredada del `.env` local) se sustituye por esta, igual que
// el esquema de la app trata `''` como no configurada (env.schema.ts). Si el
// entorno ya trae una clave válida, se respeta.
if (!process.env.ENCRYPTION_KEY) {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
}

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.integration-spec.ts'],
    environment: 'node',
    // Integración contra Postgres real: el primer caso paga el arranque en frío
    // (init de Nest + primera query del engine Prisma + carga nativa de bcrypt +
    // primera transacción interactiva), que en máquinas lentas supera 30s. El
    // login en estado estable es rápido; este margen cubre solo ese coste único.
    testTimeout: 60000,
    hookTimeout: 60000,
    // Corren en serie (un proceso) para no mezclar datos entre specs contra la BD real.
    fileParallelism: false,
    pool: 'forks',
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
