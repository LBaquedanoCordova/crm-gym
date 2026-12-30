import { z } from 'zod';
import { INVOICE_STATUSES } from '../domain/billing.js';
import { optionalText } from '../internal/zod.js';

/**
 * Contratos de facturación electrónica (Fase 4, módulo Billing). La configuración
 * del emisor y del OSE es por negocio y la edita solo el owner (config sensible). El
 * token del OSE se guarda cifrado at-rest y NUNCA se devuelve por la API (la vista
 * solo expone `oseConfigured: boolean`), igual que el access_token de WhatsApp.
 */
export const updateBillingConfigSchema = z.object({
  billingEnabled: z.boolean(),
  ruc: optionalText(z.string().regex(/^\d{11}$/, 'El RUC debe tener 11 dígitos.')),
  legalName: optionalText(z.string().trim().max(200)),
  series: z
    .string()
    .trim()
    .regex(/^[A-Z]\d{3}$/, 'La serie debe ser una letra y 3 dígitos (p. ej. B001).')
    .default('B001'),
  oseBaseUrl: optionalText(z.string().url('La URL del OSE no es válida.')),
  // Vacío/omitido CONSERVA el token guardado; un valor nuevo lo reemplaza (cifrado).
  oseToken: z.string().optional(),
});
export type UpdateBillingConfigInput = z.infer<typeof updateBillingConfigSchema>;

/** Listado de boletas con filtro opcional por estado (seguimiento). */
export const listInvoicesSchema = z.object({
  status: z.enum(INVOICE_STATUSES).optional(),
});
export type ListInvoicesInput = z.infer<typeof listInvoicesSchema>;

/** Reemisión manual de una boleta FAILED (owner/admin). */
export const retryInvoiceSchema = z.object({ id: z.string().uuid() });
export type RetryInvoiceInput = z.infer<typeof retryInvoiceSchema>;
