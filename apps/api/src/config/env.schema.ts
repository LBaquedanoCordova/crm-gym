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

  // Máximo de intentos por IP (ventana de 5 min) en mutaciones de auth sensibles
  // (login/refresh/logout): mitiga fuerza bruta. El default productivo es 10; se
  // eleva solo en el arnés E2E (muchos logins por corrida desde la misma IP).
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  // ---- Jobs programados (Fase 3) ----
  // Arranca pg-boss (crons de vencimientos/recordatorios + worker de WhatsApp) al
  // bootstrap. `false` en tests/CI para no abrir conexiones ni crear el schema pgboss.
  JOBS_ENABLED: booleanFromString.default(true),

  // ---- WhatsApp (Fase 3) ----
  // Base de la Graph API de Meta. Las credenciales (phone_number_id, access_token)
  // son por negocio y viven en TenantSettings; sin ellas el provider corre en modo
  // log/disabled (el alta real de la cuenta y plantillas aprobadas es Fase 5).
  WHATSAPP_API_BASE_URL: z.string().min(1).default('https://graph.facebook.com/v21.0'),

  // ---- Facturación electrónica / OSE (Fase 4) ----
  // Base de la API REST del OSE (operador de servicios electrónicos SUNAT). Las
  // credenciales (token) son por negocio y viven cifradas en TenantSettings; sin
  // token el proveedor corre en modo log/mock (el alta real del OSE es Fase 5). Un
  // negocio puede sobreescribir esta base con su propia URL de OSE en sus settings.
  OSE_API_BASE_URL: z.string().min(1).default('https://ose.example.test/api/v1'),

  // ---- Cifrado de secretos por tenant (Fase 3) ----
  // Clave AES-256-GCM en base64 (32 bytes) para cifrar at-rest secretos por negocio
  // (hoy el access_token de WhatsApp en TenantSettings). Opcional en runtime, pero
  // REQUERIDA para habilitar WhatsApp con credenciales. Genera una con:
  //   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  // Cadena vacía (p. ej. `ENCRYPTION_KEY=""` en .env o una var de entorno sin valor)
  // se trata como no configurada.
  ENCRYPTION_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .refine((value) => Buffer.from(value, 'base64').length === 32, {
        message: 'ENCRYPTION_KEY debe ser 32 bytes en base64.',
      })
      .optional(),
  ),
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
