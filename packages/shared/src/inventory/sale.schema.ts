import { z } from 'zod';
import { MAX_SALE_QUANTITY } from '../domain/inventory.js';
import { PAYMENT_METHODS } from '../domain/payments.js';
import { numericField } from '../internal/zod.js';

/**
 * Contratos de la venta de productos (Fase 4). La venta descuenta stock y se registra
 * en la misma caja que las membresías (requiere caja abierta). El monto lo calcula el
 * sistema desde el precio de cada producto (no se teclea — regla "pago seguro").
 * `idempotencyKey` deduplica el doble-submit, igual que el cobro de membresía.
 */
const saleItem = z.object({
  productId: z.string().uuid('Selecciona un producto.'),
  quantity: numericField(
    z
      .number({ message: 'La cantidad es requerida.' })
      .int('La cantidad debe ser un número entero.')
      .min(1, 'La cantidad mínima es 1.')
      .max(MAX_SALE_QUANTITY, 'La cantidad es demasiado alta.'),
  ),
});

export const sellProductsSchema = z.object({
  // Cliente opcional (venta walk-in). Con cliente + documento y Billing activo se
  // emite boleta; sin él, recibo interno.
  clientId: z.string().uuid().optional(),
  items: z.array(saleItem).min(1, 'Agrega al menos un producto.').max(50),
  method: z.enum(PAYMENT_METHODS, { message: 'Medio de pago inválido.' }),
  idempotencyKey: z.string().uuid('Clave de idempotencia inválida.'),
});
export type SellProductsInput = z.infer<typeof sellProductsSchema>;

/** Anulación de una venta de productos (restaura stock; auditada, caja abierta). */
export const voidSaleSchema = z.object({
  paymentId: z.string().uuid(),
  reason: z.string().trim().min(3, 'Indica el motivo de la anulación.').max(200),
});
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;
