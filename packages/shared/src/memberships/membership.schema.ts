import { z } from 'zod';
import { DISCOUNT_TYPES, MAX_FREEZE_DAYS_PER_PERIOD } from '../domain/membership.js';
import { numericField } from '../internal/zod.js';

/**
 * Contratos de operaciones sobre membresías: asignación, renovación,
 * congelamiento y anulación. Los descuentos solo los aplican owner/admin (se
 * valida el permiso `membership:discount` en el backend, además del schema).
 */

const discountType = z.enum(DISCOUNT_TYPES, { message: 'Tipo de descuento inválido.' });
const discountPercent = numericField(
  z
    .number()
    .min(0, 'El descuento no puede ser negativo.')
    .max(100, 'El descuento no puede superar el 100%.')
    .optional(),
).optional();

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

// La asignación NO acepta fecha de inicio: el inicio es siempre HOY (día del
// cobro). No se permite backdating; lo acordado con recepción se maneja fuera
// del sistema. Ver computeEndDate / PaymentsService.collect.
const assignObject = z.object({
  clientId: z.string().uuid(),
  planId: z.string().uuid('Selecciona un plan.'),
  discountType: discountType.optional(),
  discountPercent,
});

export const assignMembershipSchema = assignObject.superRefine(enforceDiscountPair);
export type AssignMembershipInput = z.infer<typeof assignMembershipSchema>;

// La renovación no acepta fecha de inicio: el servicio encadena el nuevo período
// tras el vencimiento actual (o desde hoy si ya venció). Ver computeRenewal.
export const renewMembershipSchema = z
  .object({
    membershipId: z.string().uuid(),
    planId: z.string().uuid('Selecciona un plan.'),
    discountType: discountType.optional(),
    discountPercent,
  })
  .superRefine(enforceDiscountPair);
export type RenewMembershipInput = z.infer<typeof renewMembershipSchema>;

export const freezeMembershipSchema = z.object({
  membershipId: z.string().uuid(),
  days: numericField(
    z
      .number({ message: 'Indica los días a congelar.' })
      .int('Los días deben ser un número entero.')
      .min(1, 'Debe congelar al menos 1 día.')
      .max(MAX_FREEZE_DAYS_PER_PERIOD, `Máximo ${MAX_FREEZE_DAYS_PER_PERIOD} días por período.`),
  ),
});
export type FreezeMembershipInput = z.infer<typeof freezeMembershipSchema>;

export const membershipIdSchema = z.object({ membershipId: z.string().uuid() });
export type MembershipIdInput = z.infer<typeof membershipIdSchema>;
