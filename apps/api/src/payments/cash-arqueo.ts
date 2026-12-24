import { CASH_PAYMENT_METHODS, PAYMENT_METHODS, type PaymentMethod } from '@crm-gym/shared';

/**
 * Lógica de negocio pura del arqueo de caja (sin BD): totales por medio de pago,
 * efectivo esperado y diferencia (faltante/sobrante) al cerrar el turno. Es
 * lógica crítica del negocio (el dinero del día), desarrollada con TDD (ver
 * cash-arqueo.spec.ts).
 *
 * Reglas:
 * - Solo los pagos COMPLETED cuentan; los anulados (VOIDED) quedan fuera (una
 *   anulación no devuelve dinero, solo deja de sumar).
 * - El efectivo esperado considera únicamente el medio efectivo (los digitales
 *   Yape/Plin no están en el cajón): `opening + efectivo cobrado − egresos`.
 * - La diferencia del arqueo es `contado − esperado` (positivo = sobrante).
 */

export interface SummaryPayment {
  method: PaymentMethod;
  amount: number;
  /** Solo se suman los COMPLETED. */
  status: 'COMPLETED' | 'VOIDED';
}

export interface SummaryExpense {
  amount: number;
}

export interface SessionSummaryInput {
  openingAmount: number;
  payments: readonly SummaryPayment[];
  expenses: readonly SummaryExpense[];
}

export interface SessionSummary {
  openingAmount: number;
  totalsByMethod: Record<PaymentMethod, number>;
  /** Total cobrado (todos los medios, solo COMPLETED). */
  totalCollected: number;
  /** Cobrado en efectivo (entra al cajón). */
  cashCollected: number;
  /** Cobrado en medios digitales (Yape/Plin). */
  digitalCollected: number;
  totalExpenses: number;
  /** Efectivo esperado en el cajón al cerrar. */
  expectedCash: number;
}

export interface ArqueoResult {
  expectedCash: number;
  countedCash: number;
  /** contado − esperado. Positivo = sobrante; negativo = faltante. */
  difference: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isCashMethod(method: PaymentMethod): boolean {
  return CASH_PAYMENT_METHODS.includes(method);
}

/** Totales del turno a partir de la apertura, los pagos y los egresos. */
export function summarizeSession({
  openingAmount,
  payments,
  expenses,
}: SessionSummaryInput): SessionSummary {
  const totalsByMethod = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, 0])) as Record<
    PaymentMethod,
    number
  >;

  for (const payment of payments) {
    if (payment.status !== 'COMPLETED') continue;
    totalsByMethod[payment.method] += payment.amount;
  }

  let cashCollected = 0;
  let digitalCollected = 0;
  for (const method of PAYMENT_METHODS) {
    totalsByMethod[method] = round2(totalsByMethod[method]);
    if (isCashMethod(method)) cashCollected += totalsByMethod[method];
    else digitalCollected += totalsByMethod[method];
  }

  const totalExpenses = round2(expenses.reduce((sum, e) => sum + e.amount, 0));
  const totalCollected = round2(cashCollected + digitalCollected);
  const expectedCash = round2(openingAmount + cashCollected - totalExpenses);

  return {
    openingAmount: round2(openingAmount),
    totalsByMethod,
    totalCollected,
    cashCollected: round2(cashCollected),
    digitalCollected: round2(digitalCollected),
    totalExpenses,
    expectedCash,
  };
}

/** Arqueo: compara el efectivo contado contra el esperado. */
export function computeArqueo(expectedCash: number, countedCash: number): ArqueoResult {
  return {
    expectedCash: round2(expectedCash),
    countedCash: round2(countedCash),
    difference: round2(countedCash - expectedCash),
  };
}
