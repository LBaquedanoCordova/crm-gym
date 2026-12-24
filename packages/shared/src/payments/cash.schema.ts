import { z } from 'zod';
import { numericField, optionalText } from '../internal/zod.js';

/**
 * Contratos de la caja: apertura con monto inicial, registro de egresos y
 * cierre/arqueo diario (definición de producto §5, §8). Montos en soles (S/).
 */

const money = numericField(
  z
    .number({ message: 'El monto es requerido.' })
    .min(0, 'El monto no puede ser negativo.')
    .max(9_999_999.99, 'El monto es demasiado alto.'),
);

/** Apertura de caja con monto inicial. Una sola caja abierta por negocio. */
export const openCashSchema = z.object({
  openingAmount: money,
  notes: optionalText(z.string().trim().max(200)),
});
export type OpenCashInput = z.infer<typeof openCashSchema>;

/** Cierre/arqueo: monto de efectivo contado al cerrar el turno. */
export const closeCashSchema = z.object({
  countedCashAmount: money,
  notes: optionalText(z.string().trim().max(200)),
});
export type CloseCashInput = z.infer<typeof closeCashSchema>;

/** Egreso de caja (salida de efectivo del turno; solo owner/admin). */
export const registerExpenseSchema = z.object({
  amount: numericField(
    z
      .number({ message: 'El monto es requerido.' })
      .positive('El egreso debe ser mayor a 0.')
      .max(9_999_999.99, 'El monto es demasiado alto.'),
  ),
  reason: z
    .string()
    .trim()
    .min(3, 'Indica el motivo del egreso.')
    .max(200, 'El motivo es demasiado largo.'),
});
export type RegisterExpenseInput = z.infer<typeof registerExpenseSchema>;

/** Historial paginado de turnos de caja cerrados. */
export const cashHistorySchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
});
export type CashHistoryInput = z.infer<typeof cashHistorySchema>;

export const cashSessionIdSchema = z.object({ sessionId: z.string().uuid() });
export type CashSessionIdInput = z.infer<typeof cashSessionIdSchema>;
