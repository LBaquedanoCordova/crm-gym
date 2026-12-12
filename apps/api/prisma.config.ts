import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from '@prisma/config';

// La CLI de Prisma (migrate/seed) se ejecuta con cwd = apps/api y no sube al root
// del monorepo a buscar el `.env`. El runtime NestJS sí lo carga (ConfigModule,
// envFilePath ['.env', '../../.env']); aquí lo cargamos explícitamente para que
// `prisma migrate deploy` y `prisma db seed` dispongan de DATABASE_URL y
// DATABASE_MIGRATION_URL. En Docker este archivo no existe (las variables vienen
// de docker-compose) y el guard por existencia lo convierte en un no-op.
for (const envPath of [
  resolve(process.cwd(), '..', '..', '.env'),
  resolve(process.cwd(), '.env'),
]) {
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
