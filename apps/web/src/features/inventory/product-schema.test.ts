import { describe, expect, it } from 'vitest';
import { createProductSchema, updateProductSchema } from '@crm-gym/shared';

/**
 * Contrato del producto (Fase 4). Regresión de la decisión de cierre: la EDICIÓN no
 * cambia el stock (se mueve solo por "Ajustar stock" o por una venta/anulación, siempre
 * auditado), así que `updateProductSchema` omite `stock`. El alta sí lo exige.
 */
const base = {
  name: 'Agua 625ml',
  price: 2.5,
  stock: 10,
  lowStockThreshold: 3,
  isActive: true,
};

describe('createProductSchema', () => {
  it('acepta un producto válido con stock inicial', () => {
    const result = createProductSchema.safeParse(base);
    expect(result.success).toBe(true);
  });

  it('exige el nombre (mensaje en español)', () => {
    const result = createProductSchema.safeParse({ ...base, name: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const message = result.error.issues.find((i) => i.path.includes('name'))?.message;
      expect(message).toBe('El nombre del producto es requerido.');
    }
  });

  it('rechaza un precio negativo', () => {
    const result = createProductSchema.safeParse({ ...base, price: -1 });
    expect(result.success).toBe(false);
  });

  it('rechaza un stock negativo', () => {
    const result = createProductSchema.safeParse({ ...base, stock: -5 });
    expect(result.success).toBe(false);
  });
});

describe('updateProductSchema', () => {
  it('no incluye stock en la salida (la edición no toca el stock)', () => {
    const result = updateProductSchema.safeParse({ ...base, id: crypto.randomUUID() });
    expect(result.success).toBe(true);
    if (result.success) {
      expect('stock' in result.data).toBe(false);
    }
  });

  it('exige un id válido', () => {
    const result = updateProductSchema.safeParse({ ...base, id: 'no-uuid' });
    expect(result.success).toBe(false);
  });

  it('acepta la edición sin enviar stock', () => {
    const { stock: _stock, ...withoutStock } = base;
    const result = updateProductSchema.safeParse({ ...withoutStock, id: crypto.randomUUID() });
    expect(result.success).toBe(true);
  });
});
