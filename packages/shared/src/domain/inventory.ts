/**
 * Constantes del dominio de inventario (Fase 4, módulo opcional). El catálogo de
 * productos es configurable por cada negocio; la venta descuenta stock y se registra
 * en la misma caja que las membresías. El frontend consume estas constantes sin
 * literales sueltos.
 */

/** Cantidad máxima por línea de venta (barrera de sanidad, no regla de negocio). */
export const MAX_SALE_QUANTITY = 1000;

/** Modo de ajuste manual de stock (reposición o corrección), auditado. */
export const STOCK_ADJUST_MODES = ['SET', 'ADD'] as const;
export type StockAdjustMode = (typeof STOCK_ADJUST_MODES)[number];

export const STOCK_ADJUST_MODE_LABELS: Record<StockAdjustMode, string> = {
  SET: 'Fijar stock',
  ADD: 'Sumar/restar',
};

/** `true` si el stock actual está en o por debajo del umbral de alerta. */
export function isLowStock(stock: number, threshold: number): boolean {
  return stock <= threshold;
}
