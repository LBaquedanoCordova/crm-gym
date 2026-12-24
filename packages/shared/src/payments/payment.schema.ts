import { z } from 'zod';
import { DISCOUNT_TYPES } from '../domain/membership.js';
import { COLLECT_OPERATIONS, PAYMENT_METHODS } from '../domain/payments.js';
import { numericField } from '../internal/zod.js';

/**
 * Contratos del cobro en caja. El cobro es atómico: activa (ASSIGN) o extiende
 * (RENEW) una membresía y registra el pago con su recibo interno en una sola
 * transacción (requiere caja abierta). Los descuentos solo los aplican
 * owner/admin (se valida el permiso `membership:discount` en el backend).
 */

const discountType = z.enum(DISCOUNT_TYPES, { message: 'Tipo de descuento inválido.' });
// Opcional y tolerante a inputs vacíos (NaN/""→undefined): activar y desactivar
// "aplicar descuento" en el formulario nunca deja un NaN que bloquee el envío.
const discountPercent = numericField(
  z
    .number()
    .min(0, 'El descuento no puede ser negativo.')
    .max(100, 'El descuento no puede superar el 100%.')
    .optional(),
).optional();
const method = z.enum(PAYMENT_METHODS, { message: 'Medio de pago inválido.' });
const planId = z.string().uuid('Selecciona un plan.');

/** Si se indica un tipo de descuento, el porcentaje debe ser > 0 (y viceversa). */
function enforceDiscountPair(
  data: { discountType?: string; discountPercent?: number },
  ctx: z.RefinementCtx,
): void {
  const hasType = data.discountType != null;
  const hasPercent = data.discountPercent != null && data.discountPercent > 0;
  if (hasType && !hasPercent) {
    ctx.addIssue({
      code: 'custom',
      path: ['discountPercent'],
      message: 'Indica el porcentaje de descuento.',
    });
  }
  if (hasPercent && !hasType) {
    ctx.addIssue({
      code: 'custom',
      path: ['discountType'],
      message: 'Indica el tipo de descuento.',
    });
  }
}

// Clave de idempotencia (UUID) generada por el front al abrir el diálogo de
// cobro: el backend rechaza/deduplica un segundo cobro con la misma clave
// (evita doble-submit/reenvío). Parte del "pago seguro".
const idempotencyKey = z.string().uuid('Clave de idempotencia inválida.');

// La asignación NO acepta fecha de inicio: el inicio es siempre HOY (sin backdating).
const collectAssign = z.object({
  operation: z.literal(COLLECT_OPERATIONS[0]), // 'ASSIGN'
  clientId: z.string().uuid(),
  planId,
  method,
  idempotencyKey,
  discountType: discountType.optional(),
  discountPercent,
});

const collectRenew = z.object({
  operation: z.literal(COLLECT_OPERATIONS[1]), // 'RENEW'
  membershipId: z.string().uuid(),
  planId,
  method,
  idempotencyKey,
  discountType: discountType.optional(),
  discountPercent,
});

/** Cobro de membresía (asignación o renovación) + registro de pago, atómico. */
export const collectMembershipSchema = z
  .discriminatedUnion('operation', [collectAssign, collectRenew])
  .superRefine(enforceDiscountPair);
export type CollectMembershipInput = z.infer<typeof collectMembershipSchema>;

/** Anulación/corrección de un pago mal registrado (auditada, solo owner/admin). */
export const voidPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  reason: z
    .string()
    .trim()
    .min(3, 'Indica el motivo de la anulación.')
    .max(200, 'El motivo es demasiado largo.'),
});
export type VoidPaymentInput = z.infer<typeof voidPaymentSchema>;

export const paymentIdSchema = z.object({ paymentId: z.string().uuid() });
export type PaymentIdInput = z.infer<typeof paymentIdSchema>;
