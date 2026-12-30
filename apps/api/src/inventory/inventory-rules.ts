import { isLowStock, type StockAdjustMode } from '@crm-gym/shared';

/**
 * Lógica pura del inventario (Fase 4), sin dependencias de Prisma/NestJS, para poder
 * testearla test-first. El descuento de stock real (atómico, anti-carrera) vive en el
 * servicio; aquí van el cálculo de líneas de venta, el total y la resolución de un
 * ajuste de stock.
 */

export { isLowStock };

/** Códigos de error de negocio del inventario (el servicio los mapea a TRPCError). */
export type InventoryErrorCode =
  'PRODUCT_NOT_FOUND' | 'PRODUCT_INACTIVE' | 'INSUFFICIENT_STOCK' | 'NEGATIVE_STOCK';

export class InventoryRuleError extends Error {
  constructor(
    readonly code: InventoryErrorCode,
    message: string,
    readonly productName?: string,
  ) {
    super(message);
    this.name = 'InventoryRuleError';
  }
}

/** Datos mínimos de un producto para armar la venta. */
export interface ProductInfo {
  id: string;
  name: string;
  price: number;
  stock: number;
  isActive: boolean;
}

/** Ítem solicitado (ya validado por Zod: quantity entero >= 1). */
export interface SaleItemInput {
  productId: string;
  quantity: number;
}

/** Línea resuelta de la venta, con snapshot de nombre y precio. */
export interface SaleLine {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Agrupa ítems repetidos del mismo producto sumando cantidades (el usuario podría
 * añadir el mismo producto en dos líneas). Preserva el primer orden de aparición.
 */
function mergeItems(items: readonly SaleItemInput[]): SaleItemInput[] {
  const byProduct = new Map<string, number>();
  const order: string[] = [];
  for (const item of items) {
    if (!byProduct.has(item.productId)) order.push(item.productId);
    byProduct.set(item.productId, (byProduct.get(item.productId) ?? 0) + item.quantity);
  }
  return order.map((productId) => ({ productId, quantity: byProduct.get(productId)! }));
}

/**
 * Resuelve las líneas de una venta contra el catálogo: valida existencia, actividad
 * y stock suficiente, y calcula el subtotal por línea con el precio actual (snapshot).
 * Lanza `InventoryRuleError` ante cualquier problema de negocio.
 */
export function buildSaleLines(
  items: readonly SaleItemInput[],
  products: ReadonlyMap<string, ProductInfo>,
): SaleLine[] {
  return mergeItems(items).map((item) => {
    const product = products.get(item.productId);
    if (!product) {
      throw new InventoryRuleError('PRODUCT_NOT_FOUND', 'Producto no encontrado.');
    }
    if (!product.isActive) {
      throw new InventoryRuleError(
        'PRODUCT_INACTIVE',
        `El producto "${product.name}" está inactivo.`,
        product.name,
      );
    }
    if (product.stock < item.quantity) {
      throw new InventoryRuleError(
        'INSUFFICIENT_STOCK',
        `Stock insuficiente de "${product.name}" (disponible: ${product.stock}).`,
        product.name,
      );
    }
    return {
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      unitPrice: round2(product.price),
      lineTotal: round2(product.price * item.quantity),
    };
  });
}

/** Total de la venta a partir de las líneas resueltas. */
export function saleTotal(lines: readonly SaleLine[]): number {
  return round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
}

/**
 * Nuevo stock tras un ajuste manual. `SET` fija el valor; `ADD` suma/resta un delta.
 * Lanza `NEGATIVE_STOCK` si el resultado sería negativo.
 */
export function resolveAdjustedStock(
  mode: StockAdjustMode,
  current: number,
  quantity: number,
): number {
  const next = mode === 'SET' ? quantity : current + quantity;
  if (next < 0) {
    throw new InventoryRuleError('NEGATIVE_STOCK', 'El ajuste dejaría el stock en negativo.');
  }
  return next;
}
