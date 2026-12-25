import { z } from 'zod';

const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // Conexión runtime (rol app_user, sujeto a RLS).
  DATABASE_URL: z.string().min(1),
  // Conexión de migración/seed (rol owner). Opcional en runtime.
  DATABASE_MIGRATION_URL: z.string().min(1).optional(),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().min(1).default('15m'),
  JWT_REFRESH_TTL: z.string().min(1).default('7d'),

  WEB_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  COOKIE_DOMAIN: z.string().min(1).default('localhost'),
  COOKIE_SECURE: booleanFromString.default(false),

  // Saltos de proxy de confianza para que Express derive la IP real del cliente
  // (X-Forwarded-For) y el rate limiting por IP funcione. 0 en local (sin proxy);
  // 1 en producción detrás del proxy de Railway.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // ---- Jobs programados (Fase 3) ----
  // Arranca pg-boss (crons de vencimientos/recordatorios + worker de WhatsApp) al
  // bootstrap. `false` en tests/CI para no abrir conexiones ni crear el schema pgboss.
  JOBS_ENABLED: booleanFromString.default(true),

  // ---- WhatsApp (Fase 3) ----
  // Base de la Graph API de Meta. Las credenciales (phone_number_id, access_token)
  // son por negocio y viven en TenantSettings; sin ellas el provider corre en modo
  // log/disabled (el alta real de la cuenta y plantillas aprobadas es Fase 5).
  WHATSAPP_API_BASE_URL: z.string().min(1).default('https://graph.facebook.com/v21.0'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Variables de entorno inválidas:\n${details}`);
  }
  return parsed.data;
}
