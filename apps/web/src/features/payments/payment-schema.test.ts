import { describe, expect, it } from 'vitest';
import { collectMembershipSchema } from '@crm-gym/shared';

/**
 * Regresión de contrato del cobro. Cubre el bug del descuento: activar y luego
 * desactivar "aplicar descuento" dejaba el porcentaje en `NaN` (input numérico
 * vacío) y bloqueaba el envío. El schema debe tolerar NaN/"" como "sin descuento",
 * y los mensajes deben estar en español.
 */
const base = {
  operation: 'ASSIGN' as const,
  clientId: crypto.randomUUID(),
  planId: crypto.randomUUID(),
  method: 'CASH' as const,
  idempotencyKey: crypto.randomUUID(),
};

describe('collectMembershipSchema — descuento', () => {
  it('acepta un porcentaje NaN (input numérico vacío) como "sin descuento"', () => {
    const result = collectMembershipSchema.safeParse({ ...base, discountPercent: Number.NaN });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.discountPercent).toBeUndefined();
  });

  it('acepta un porcentaje vacío ("") como "sin descuento"', () => {
    const result = collectMembershipSchema.safeParse({ ...base, discountPercent: '' });
    expect(result.success).toBe(true);
  });

  it('acepta un descuento válido (tipo + porcentaje)', () => {
    const result = collectMembershipSchema.safeParse({
      ...base,
      discountType: 'STUDENT',
      discountPercent: 15,
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.discountPercent).toBe(15);
  });

  it('exige el porcentaje si se eligió un tipo de descuento (mensaje en español)', () => {
    const result = collectMembershipSchema.safeParse({ ...base, discountType: 'STUDENT' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const message = result.error.issues.find((i) => i.path.includes('discountPercent'))?.message;
      expect(message).toBe('Indica el porcentaje de descuento.');
    }
  });
});

describe('collectMembershipSchema — validaciones en español', () => {
  it('muestra "Selecciona un plan." cuando falta el plan', () => {
    const result = collectMembershipSchema.safeParse({ ...base, planId: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const message = result.error.issues.find((i) => i.path.includes('planId'))?.message;
      expect(message).toBe('Selecciona un plan.');
    }
  });
});
