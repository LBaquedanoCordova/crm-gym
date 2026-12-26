/**
 * Constantes y etiquetas del dominio de comunicación (definición de producto §5).
 * WhatsApp automático (3 tipos definidos por el sistema) + comunicación manual por
 * `wa.me`. Los enums están en sincronía con Prisma (`MessageType`, `MessageChannel`,
 * `MessageStatus`).
 */

// --- Tipo de mensaje automático ------------------------------------------
/**
 * Los únicos 3 mensajes automáticos del sistema (producto §8: no hay envío libre
 * por API). El resto de la comunicación es manual por `wa.me`.
 */
export const MESSAGE_TYPES = ['WELCOME', 'PAYMENT_CONFIRMATION', 'EXPIRATION_REMINDER'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_TYPE_LABELS: Record<MessageType, string> = {
  WELCOME: 'Bienvenida',
  PAYMENT_CONFIRMATION: 'Confirmación de pago',
  EXPIRATION_REMINDER: 'Recordatorio de vencimiento',
};

// --- Canal de envío -------------------------------------------------------
/**
 * WHATSAPP: envío automático por la API oficial (de pago). WA_ME: enlace manual
 * `wa.me` (sin costo de API), usado para morosos/riesgo de abandono y otros avisos.
 */
export const MESSAGE_CHANNELS = ['WHATSAPP', 'WA_ME'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

export const MESSAGE_CHANNEL_LABELS: Record<MessageChannel, string> = {
  WHATSAPP: 'WhatsApp API',
  WA_ME: 'wa.me (manual)',
};

// --- Estado del mensaje (outbox + bitácora) -------------------------------
/**
 * PENDING: encolado, aún no enviado. SENT: entregado a la API de Meta. FAILED:
 * la API devolvió error (reintentable). SKIPPED: no se envió por regla de negocio
 * (cliente sin teléfono, canal deshabilitado por el negocio), no es un error.
 */
export const MESSAGE_STATUSES = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = {
  PENDING: 'Pendiente',
  SENT: 'Enviado',
  FAILED: 'Fallido',
  SKIPPED: 'Omitido',
};

// --- Reglas de negocio (parámetros) ---------------------------------------
/**
 * Offsets (días antes del vencimiento) en que se envía el recordatorio automático,
 * por defecto. Decisión de producto: 2 envíos automáticos (7 y 1 días antes),
 * deduplicados por período; tras vencer, el seguimiento es manual por `wa.me`.
 * Configurable por negocio en `TenantSettings.reminderOffsetsDays`.
 */
export const DEFAULT_REMINDER_OFFSETS_DAYS: readonly number[] = [7, 1];

/** Offset máximo admitido (días antes del vencimiento) para un recordatorio. */
export const MAX_REMINDER_OFFSET_DAYS = 60;
