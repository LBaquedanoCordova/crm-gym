import { z } from 'zod';
import { MEMBERSHIP_PLAN_KINDS, PLAN_DURATION_UNITS } from '../domain/membership.js';
import { numericField } from '../internal/zod.js';

/**
 * Contratos del catálogo de planes de membresía. Planes y precios configurables
 * por cada negocio (definición de producto §5). Precio en soles (S/).
 *
 * La vigencia se define por unidad: `MONTH` = mes(es) calendario con fin inclusivo
 * (el "mismo día del mes siguiente" el cliente ya paga; ver `computeEndDate`),
 * `DAY` = días. El pase diario es `DAY`/1.
 */
const planObject = z.object({
  name: z.string().trim().min(1, 'El nombre del plan es requerido.').max(80),
  kind: z.enum(MEMBERSHIP_PLAN_KINDS, { message: 'Tipo de plan inválido.' }),
  durationUnit: z.enum(PLAN_DURATION_UNITS, { message: 'Unidad de duración inválida.' }),
  durationValue: numericField(
    z
      .number({ message: 'La duración es requerida.' })
      .int('La duración debe ser un número entero.')
      .min(1, 'La duración mínima es 1.')
      .max(3660, 'La duración es demasiado larga.'),
  ),
  price: numericField(
    z
      .number({ message: 'El precio es requerido.' })
      .min(0, 'El precio no puede ser negativo.')
      .max(99999.99, 'El precio es demasiado alto.'),
  ),
  isActive: z.boolean().default(true),
});

/**
 * El pase diario debe ser exactamente `DAY`/1. Además, los planes en meses se
 * limitan a 120 (10 años) para evitar valores absurdos.
 */
function enforcePlanDuration(
  data: { kind: string; durationUnit: string; durationValue: number },
  ctx: z.RefinementCtx,
): void {
  if (data.kind === 'DAILY_PASS' && !(data.durationUnit === 'DAY' && data.durationValue === 1)) {
    ctx.addIssue({
      code: 'custom',
      path: ['durationValue'],
      message: 'El pase diario debe durar exactamente 1 día.',
    });
  }
  if (data.durationUnit === 'MONTH' && data.durationValue > 120) {
    ctx.addIssue({
      code: 'custom',
      path: ['durationValue'],
      message: 'La duración máxima en meses es 120.',
    });
  }
}

export const createPlanSchema = planObject.superRefine(enforcePlanDuration);
export type CreatePlanInput = z.infer<typeof createPlanSchema>;

export const updatePlanSchema = planObject
  .extend({ id: z.string().uuid() })
  .superRefine(enforcePlanDuration);
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export const planIdSchema = z.object({ id: z.string().uuid() });
export type PlanIdInput = z.infer<typeof planIdSchema>;
