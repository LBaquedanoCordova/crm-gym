import { z } from 'zod';
import { optionalText } from '../internal/zod.js';
import { MAX_REMINDER_OFFSET_DAYS } from '../domain/communication.js';

/**
 * Contratos de comunicación: configuración de mensajería por negocio (WhatsApp y
 * recordatorios), seguimiento de envíos y lista de contacto por `wa.me`.
 */

/**
 * Settings de mensajería del negocio (solo owner). El `accessToken` de WhatsApp es
 * sensible: el backend nunca lo devuelve en claro (expone solo si está configurado).
 * Los offsets de recordatorio son días ANTES del vencimiento (p. ej. [7, 1]).
 */
export const updateTenantSettingsSchema = z.object({
  whatsappEnabled: z.boolean(),
  whatsappPhoneNumberId: optionalText(z.string().trim().max(64)),
  // Vacío = no se cambia el token guardado; un valor nuevo lo reemplaza.
  whatsappAccessToken: optionalText(z.string().trim().max(512)),
  reminderEnabled: z.boolean(),
  reminderOffsetsDays: z
    .array(z.number().int().min(0).max(MAX_REMINDER_OFFSET_DAYS))
    .max(5, 'Como máximo 5 recordatorios por período.')
    // Normaliza: únicos y descendentes (primero el más lejano al vencimiento).
    .transform((offsets) => Array.from(new Set(offsets)).sort((a, b) => b - a)),
  welcomeEnabled: z.boolean(),
  paymentConfirmationEnabled: z.boolean(),
});
export type UpdateTenantSettingsInput = z.infer<typeof updateTenantSettingsSchema>;

/** Rango de fechas opcional para el seguimiento de envíos automáticos. */
export const communicationTrackingSchema = z.object({
  from: optionalText(z.coerce.date()),
  to: optionalText(z.coerce.date()),
});
export type CommunicationTrackingInput = z.infer<typeof communicationTrackingSchema>;
