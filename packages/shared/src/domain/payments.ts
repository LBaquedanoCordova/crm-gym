/**
 * Constantes y etiquetas del dominio de pagos y caja (definición de producto §5,
 * §8). Enums en sincronía con Prisma (`PaymentMethod`, `PaymentStatus`,
 * `CashSessionStatus`). El cobro es presencial: efectivo o Yape/Plin; el sistema
 * solo registra (no cobra en línea). El frontend consume estas constantes para
 * selects y badges sin literales sueltos.
 */

// --- Medio de pago --------------------------------------------------------
export const PAYMENT_METHODS = ['CASH', 'YAPE', 'PLIN'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  YAPE: 'Yape',
  PLIN: 'Plin',
};

/** Medios que cuentan como efectivo físico para el arqueo (vs. digitales). */
export const CASH_PAYMENT_METHODS: readonly PaymentMethod[] = ['CASH'];

export function paymentMethodLabel(value: string): string {
  return (PAYMENT_METHODS as readonly string[]).includes(value)
    ? PAYMENT_METHOD_LABELS[value as PaymentMethod]
    : value;
}

// --- Estado del pago ------------------------------------------------------
export const PAYMENT_STATUSES = ['COMPLETED', 'VOIDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  COMPLETED: 'Registrado',
  VOIDED: 'Anulado',
};

// --- Estado del turno de caja ---------------------------------------------
export const CASH_SESSION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type CashSessionStatus = (typeof CASH_SESSION_STATUSES)[number];

export const CASH_SESSION_STATUS_LABELS: Record<CashSessionStatus, string> = {
  OPEN: 'Abierta',
  CLOSED: 'Cerrada',
};

// --- Operación de cobro ---------------------------------------------------
/**
 * El cobro activa o extiende una membresía de forma atómica: ASSIGN crea una
 * membresía nueva; RENEW extiende la existente. El pago queda ligado a esa
 * operación (recibo interno) en una sola transacción.
 */
export const COLLECT_OPERATIONS = ['ASSIGN', 'RENEW'] as const;
export type CollectOperation = (typeof COLLECT_OPERATIONS)[number];
