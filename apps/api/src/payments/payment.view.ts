import {
  PAYMENT_METHOD_LABELS,
  type PaymentKind,
  type PaymentMethod,
  type PaymentStatus,
} from '@crm-gym/shared';
import { toYmdOrNull } from '../common/utils/time.js';
import type {
  CashExpense,
  CashRegisterSession,
  Client,
  Membership,
  MembershipPlan,
  Payment,
  User,
} from '../prisma/client.js';
import type { SessionSummary } from './cash-arqueo.js';

type Actor = Pick<User, 'firstName' | 'lastName'> | null;

function fullName(actor: Actor): string | null {
  return actor ? `${actor.firstName} ${actor.lastName}` : null;
}

// --- Pago -----------------------------------------------------------------
export type PaymentWithRelations = Payment & {
  client?: Pick<Client, 'firstName' | 'lastName' | 'documentNumber'> | null;
  membership?: (Membership & { plan: Pick<MembershipPlan, 'name'> }) | null;
  plan?: Pick<MembershipPlan, 'name'> | null;
  collectedBy?: Actor;
  voidedBy?: Actor;
};

export interface PublicPayment {
  id: string;
  receiptNumber: number;
  amount: number;
  method: PaymentMethod;
  methodLabel: string;
  status: PaymentStatus;
  /** Origen del cobro: membresía o venta de productos (Fase 4). */
  kind: PaymentKind;
  /** Concepto legible: el plan de la membresía, o "Venta de productos". */
  conceptLabel: string;
  clientId: string | null;
  clientName: string | null;
  planName: string | null;
  /** Período de vigencia que este cobro pagó (YYYY-MM-DD, inclusive). */
  periodStart: string | null;
  periodEnd: string | null;
  collectedByName: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  voidedAt: Date | null;
  createdAt: Date;
}

export function toPublicPayment(payment: PaymentWithRelations): PublicPayment {
  const planName = payment.plan?.name ?? payment.membership?.plan.name ?? null;
  return {
    id: payment.id,
    receiptNumber: payment.receiptNumber,
    amount: Number(payment.amount),
    method: payment.method,
    methodLabel: PAYMENT_METHOD_LABELS[payment.method],
    status: payment.status,
    kind: payment.kind,
    conceptLabel: payment.kind === 'PRODUCT' ? 'Venta de productos' : (planName ?? 'Membresía'),
    clientId: payment.clientId,
    clientName: payment.client ? `${payment.client.firstName} ${payment.client.lastName}` : null,
    planName,
    periodStart: toYmdOrNull(payment.periodStart),
    periodEnd: toYmdOrNull(payment.periodEnd),
    collectedByName: fullName(payment.collectedBy ?? null),
    voidedByName: fullName(payment.voidedBy ?? null),
    voidReason: payment.voidReason,
    voidedAt: payment.voidedAt,
    createdAt: payment.createdAt,
  };
}

// --- Recibo interno (no tributario) ---------------------------------------
export type PaymentForReceipt = Payment & {
  client: Pick<Client, 'firstName' | 'lastName' | 'documentType' | 'documentNumber'> | null;
  membership: (Membership & { plan: Pick<MembershipPlan, 'name'> }) | null;
  plan: Pick<MembershipPlan, 'name'> | null;
  collectedBy: Actor;
};

export interface ReceiptView {
  receiptNumber: number;
  issuedAt: Date;
  amount: number;
  method: PaymentMethod;
  methodLabel: string;
  clientName: string | null;
  documentNumber: string | null;
  planName: string | null;
  /** Período que el cobro pagó (YYYY-MM-DD, inclusive). */
  periodStart: string | null;
  periodEnd: string | null;
  collectedByName: string | null;
}

export function toReceiptView(payment: PaymentForReceipt): ReceiptView {
  return {
    receiptNumber: payment.receiptNumber,
    issuedAt: payment.createdAt,
    amount: Number(payment.amount),
    method: payment.method,
    methodLabel: PAYMENT_METHOD_LABELS[payment.method],
    clientName: payment.client ? `${payment.client.firstName} ${payment.client.lastName}` : null,
    documentNumber: payment.client?.documentNumber ?? null,
    planName: payment.plan?.name ?? payment.membership?.plan.name ?? null,
    periodStart: toYmdOrNull(payment.periodStart),
    periodEnd: toYmdOrNull(payment.periodEnd),
    collectedByName: fullName(payment.collectedBy),
  };
}

// --- Turno de caja (resumen para la pantalla) -----------------------------
export interface CashSessionView {
  id: string;
  status: CashRegisterSession['status'];
  openingAmount: number;
  openedAt: Date;
  openedByName: string | null;
  openingNotes: string | null;
  closedAt: Date | null;
  closedByName: string | null;
  countedCashAmount: number | null;
  expectedCashAmount: number | null;
  difference: number | null;
  closingNotes: string | null;
}

export function toCashSessionView(
  session: CashRegisterSession & { openedBy?: Actor; closedBy?: Actor },
): CashSessionView {
  return {
    id: session.id,
    status: session.status,
    openingAmount: Number(session.openingAmount),
    openedAt: session.openedAt,
    openedByName: fullName(session.openedBy ?? null),
    openingNotes: session.openingNotes,
    closedAt: session.closedAt,
    closedByName: fullName(session.closedBy ?? null),
    countedCashAmount: session.countedCashAmount == null ? null : Number(session.countedCashAmount),
    expectedCashAmount:
      session.expectedCashAmount == null ? null : Number(session.expectedCashAmount),
    difference: session.difference == null ? null : Number(session.difference),
    closingNotes: session.closingNotes,
  };
}

export interface ExpenseView {
  id: string;
  amount: number;
  reason: string;
  createdByName: string | null;
  createdAt: Date;
}

export function toExpenseView(expense: CashExpense & { createdBy?: Actor }): ExpenseView {
  return {
    id: expense.id,
    amount: Number(expense.amount),
    reason: expense.reason,
    createdByName: fullName(expense.createdBy ?? null),
    createdAt: expense.createdAt,
  };
}

/** Totales del turno expuestos al frontend (redondeados a soles). */
export type CashSummaryView = SessionSummary;

export { type SessionSummary };
