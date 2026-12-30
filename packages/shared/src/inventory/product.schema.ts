import { z } from 'zod';
import { STOCK_ADJUST_MODES } from '../domain/inventory.js';
import { numericField } from '../internal/zod.js';

/**
 * Contratos del catálogo de productos (Fase 4, módulo Inventory). Productos, precios
 * y stock configurables por cada negocio. Precio en soles (S/). El stock inicial se
 * fija al crear; la reposición/corrección posterior usa `adjustStockSchema` (auditado).
 */
const productObject = z.object({
  name: z.string().trim().min(1, 'El nombre del producto es requerido.').max(80),
  price: numericField(
    z
      .number({ message: 'El precio es requerido.' })
      .min(0, 'El precio no puede ser negativo.')
      .max(99999.99, 'El precio es demasiado alto.'),
  ),
  stock: numericField(
    z
      .number({ message: 'El stock es requerido.' })
      .int('El stock debe ser un número entero.')
      .min(0, 'El stock no puede ser negativo.')
      .max(1_000_000, 'El stock es demasiado alto.'),
  ),
  lowStockThreshold: numericField(
    z
      .number({ message: 'El umbral es requerido.' })
      .int('El umbral debe ser un número entero.')
      .min(0, 'El umbral no puede ser negativo.')
      .max(1_000_000, 'El umbral es demasiado alto.'),
  ),
  isActive: z.boolean().default(true),
});

export const createProductSchema = productObject;
export type CreateProductInput = z.infer<typeof createProductSchema>;

// La edición NO cambia el stock: el stock se mueve solo por `adjustStock` (auditado con
// from/to) o por una venta/anulación. Así la edición nunca pisa el stock saltándose la
// bitácora. El stock inicial se fija al crear.
export const updateProductSchema = productObject.omit({ stock: true }).extend({
  id: z.string().uuid(),
});
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productIdSchema = z.object({ id: z.string().uuid() });
export type ProductIdInput = z.infer<typeof productIdSchema>;

/**
 * Ajuste manual de stock (reposición o corrección), auditado. `SET` fija el stock
 * (>= 0); `ADD` suma/resta un delta (puede ser negativo, p. ej. merma). El servicio
 * rechaza dejar el stock por debajo de 0.
 */
export const adjustStockSchema = z.object({
  id: z.string().uuid(),
  mode: z.enum(STOCK_ADJUST_MODES, { message: 'Modo de ajuste inválido.' }),
  quantity: numericField(
    z
      .number({ message: 'La cantidad es requerida.' })
      .int('La cantidad debe ser un número entero.')
      .min(-1_000_000)
      .max(1_000_000),
  ),
  reason: z.string().trim().max(200).optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
