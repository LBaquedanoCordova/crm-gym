import { z } from 'zod';

/**
 * Contrato de activación de módulos opcionales por negocio (Fase 4). Solo el owner
 * lo edita (acción `settings:update`). Un módulo desactivado no aparece en la UI del
 * gym y sus endpoints fallan PRECONDITION_FAILED.
 */
export const updateModulesSchema = z.object({
  inventoryEnabled: z.boolean(),
  billingEnabled: z.boolean(),
});
export type UpdateModulesInput = z.infer<typeof updateModulesSchema>;
