import { z } from 'zod';
import { MEMBERSHIP_PLAN_KINDS } from '../domain/membership.js';

/**
 * Contratos del catálogo de planes de membresía. Planes y precios configurables
 * por cada negocio (definición de producto §5). Precio en soles (S/).
 */
const planObject = z.object({
  name: z.string().trim().min(1, 'El nombre del plan es requerido.').max(80),
  kind: z.enum(MEMBERSHIP_PLAN_KINDS, { message: 'Tipo de plan inválido.' }),
  durationDays: z
    .number()
    .int('La duración debe ser un número entero de días.')
    .min(1, 'La duración mínima es 1 día.')
    .max(3660, 'La duración máxima es 10 años.'),
  price: z
    .number()
    .min(0, 'El precio no puede ser negativo.')
    .max(99999.99, 'El precio es demasiado alto.'),
  isActive: z.boolean().default(true),
});

/** El pase diario debe durar exactamente 1 día. */
function enforceDailyPass(
  data: { kind: string; durationDays: number },
  ctx: z.RefinementCtx,
): void {
  if (data.kind === 'DAILY_PASS' && data.durationDays !== 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['durationDays'],
      message: 'El pase diario debe durar exactamente 1 día.',
    });
  }
}

export const createPlanSchema = planObject.superRefine(enforceDailyPass);
export type CreatePlanInput = z.infer<typeof createPlanSchema>;

export const updatePlanSchema = planObject
  .extend({ id: z.string().uuid() })
  .superRefine(enforceDailyPass);
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export const planIdSchema = z.object({ id: z.string().uuid() });
export type PlanIdInput = z.infer<typeof planIdSchema>;
