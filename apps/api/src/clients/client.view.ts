import {
  GRACE_PERIOD_DAYS,
  MIN_DAYS_TO_FREEZE,
  UPCOMING_EXPIRATION_DAYS,
  type DiscountType,
  type DocumentType,
  type MembershipDerivedState,
  type MembershipPlanKind,
  type MembershipStatus,
} from '@crm-gym/shared';
import { toYmd, toYmdOrNull } from '../common/utils/time.js';
import type { Client, Membership, MembershipPlan, Payment } from '../prisma/client.js';
import { canFreeze, deriveMembershipState } from '../memberships/membership-rules.js';

type MembershipWithPlan = Membership & { plan: MembershipPlan };
type PaymentWithPlan = Payment & { plan: Pick<MembershipPlan, 'name'> | null };

/** Vista de una membresía dentro de la ficha del cliente (sección "Actual"). */
export interface ClientMembershipView {
  id: string;
  planId: string;
  planName: string;
  kind: MembershipPlanKind;
  /** Vigencia (YYYY-MM-DD, inclusive): sin desfase de zona al formatear. */
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  /** Estado derivado al día de hoy (por vencer / gracia / vencido / …). */
  state: MembershipDerivedState;
  priceAgreed: number;
  discountType: DiscountType | null;
  discountPercent: number | null;
  frozenDaysUsed: number;
  /** Fin de la ventana de pausa (YYYY-MM-DD, null si no está congelada). */
  frozenUntil: string | null;
  /** ¿Se puede congelar? (ACTIVE y con ≥ MIN_DAYS_TO_FREEZE días restantes). */
  canFreeze: boolean;
  createdAt: Date;
}

/**
 * Período de membresía dentro del historial del cliente, derivado de los PAGOS
 * (una fila por cobro COMPLETED, con el período que pagó). Así el historial de
 * membresías y los pagos quedan sincronizados por diseño.
 */
export interface ClientMembershipPeriodView {
  paymentId: string;
  planName: string | null;
  /** Vigencia del período (YYYY-MM-DD, inclusive). */
  startDate: string | null;
  endDate: string | null;
  priceAgreed: number;
  /** Estado derivado del período al día de hoy (vigente / vencido / …). */
  state: MembershipDerivedState;
  collectedAt: Date;
}

/** Forma pública de un cliente (lista / ficha). */
export interface PublicClient {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  documentType: DocumentType;
  documentNumber: string;
  phone: string | null;
  email: string | null;
  /** Fecha de nacimiento (YYYY-MM-DD): sin desfase de zona al formatear. */
  birthDate: string | null;
  accessCode: string;
  isActive: boolean;
  createdAt: Date;
  /** Membresía actual/última (si existe y no está anulada), con su estado derivado. */
  currentMembership: ClientMembershipView | null;
}

/** Ficha del cliente con el historial de períodos (desde pagos). */
export interface PublicClientDetail extends PublicClient {
  periods: ClientMembershipPeriodView[];
}

const DERIVE_OPTS = { graceDays: GRACE_PERIOD_DAYS, upcomingDays: UPCOMING_EXPIRATION_DAYS };

export function toClientMembershipView(
  membership: MembershipWithPlan,
  now: Date,
): ClientMembershipView {
  return {
    id: membership.id,
    planId: membership.planId,
    planName: membership.plan.name,
    kind: membership.plan.kind,
    startDate: toYmd(membership.startDate),
    endDate: toYmd(membership.endDate),
    status: membership.status,
    state: deriveMembershipState(
      now,
      membership.endDate,
      membership.status,
      DERIVE_OPTS,
      membership.frozenUntil,
    ),
    priceAgreed: Number(membership.priceAgreed),
    discountType: membership.discountType,
    discountPercent: membership.discountPercent == null ? null : Number(membership.discountPercent),
    frozenDaysUsed: membership.frozenDaysUsed,
    frozenUntil: toYmdOrNull(membership.frozenUntil),
    canFreeze: canFreeze(now, membership.endDate, membership.status, MIN_DAYS_TO_FREEZE),
    createdAt: membership.createdAt,
  };
}

/** Período (fila del historial) a partir de un pago COMPLETED. */
function toPeriodView(payment: PaymentWithPlan, now: Date): ClientMembershipPeriodView {
  return {
    paymentId: payment.id,
    planName: payment.plan?.name ?? null,
    startDate: toYmdOrNull(payment.periodStart),
    endDate: toYmdOrNull(payment.periodEnd),
    priceAgreed: Number(payment.amount),
    // El estado del período se deriva por su fecha de fin (los pasados → vencido).
    state: payment.periodEnd
      ? deriveMembershipState(now, payment.periodEnd, 'ACTIVE', DERIVE_OPTS)
      : 'NONE',
    collectedAt: payment.createdAt,
  };
}

/** Membresía "actual" = la última (por inicio) que no esté anulada. */
function currentOf(memberships: MembershipWithPlan[] | undefined): MembershipWithPlan | null {
  const latest = memberships?.[0] ?? null;
  return latest && latest.status !== 'CANCELLED' ? latest : null;
}

export function toPublicClient(
  client: Client & { memberships?: MembershipWithPlan[] },
  now: Date,
): PublicClient {
  const current = currentOf(client.memberships);
  return {
    id: client.id,
    code: client.code,
    firstName: client.firstName,
    lastName: client.lastName,
    documentType: client.documentType,
    documentNumber: client.documentNumber,
    phone: client.phone,
    email: client.email,
    birthDate: toYmdOrNull(client.birthDate),
    accessCode: client.accessCode,
    isActive: client.isActive,
    createdAt: client.createdAt,
    currentMembership: current ? toClientMembershipView(current, now) : null,
  };
}

export function toPublicClientDetail(
  client: Client & { memberships: MembershipWithPlan[]; payments: PaymentWithPlan[] },
  now: Date,
): PublicClientDetail {
  return {
    ...toPublicClient(client, now),
    periods: client.payments.map((p) => toPeriodView(p, now)),
  };
}
