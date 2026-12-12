import {
  GRACE_PERIOD_DAYS,
  UPCOMING_EXPIRATION_DAYS,
  type DiscountType,
  type DocumentType,
  type MembershipDerivedState,
  type MembershipPlanKind,
  type MembershipStatus,
} from '@crm-gym/shared';
import type { Client, Membership, MembershipPlan } from '../prisma/client.js';
import { deriveMembershipState } from '../memberships/membership-rules.js';

type MembershipWithPlan = Membership & { plan: MembershipPlan };

/** Vista de una membresía dentro de la ficha/historial del cliente. */
export interface ClientMembershipView {
  id: string;
  planId: string;
  planName: string;
  kind: MembershipPlanKind;
  startDate: Date;
  endDate: Date;
  status: MembershipStatus;
  /** Estado derivado al día de hoy (por vencer / gracia / vencido / …). */
  state: MembershipDerivedState;
  priceAgreed: number;
  discountType: DiscountType | null;
  discountPercent: number | null;
  frozenDaysUsed: number;
  /** Fin de la ventana de pausa (null si no está congelada). */
  frozenUntil: Date | null;
  createdAt: Date;
}

/** Forma pública de un cliente (lista / ficha). */
export interface PublicClient {
  id: string;
  firstName: string;
  lastName: string;
  documentType: DocumentType;
  documentNumber: string;
  phone: string | null;
  email: string | null;
  birthDate: Date | null;
  accessCode: string;
  isActive: boolean;
  createdAt: Date;
  /** Membresía vigente (ACTIVE/FROZEN) si existe, con su estado derivado. */
  currentMembership: ClientMembershipView | null;
}

/** Ficha del cliente con el historial completo de membresías. */
export interface PublicClientDetail extends PublicClient {
  memberships: ClientMembershipView[];
}

export function toClientMembershipView(
  membership: MembershipWithPlan,
  now: Date,
): ClientMembershipView {
  return {
    id: membership.id,
    planId: membership.planId,
    planName: membership.plan.name,
    kind: membership.plan.kind,
    startDate: membership.startDate,
    endDate: membership.endDate,
    status: membership.status,
    state: deriveMembershipState(
      now,
      membership.endDate,
      membership.status,
      { graceDays: GRACE_PERIOD_DAYS, upcomingDays: UPCOMING_EXPIRATION_DAYS },
      membership.frozenUntil,
    ),
    priceAgreed: Number(membership.priceAgreed),
    discountType: membership.discountType,
    discountPercent: membership.discountPercent == null ? null : Number(membership.discountPercent),
    frozenDaysUsed: membership.frozenDaysUsed,
    frozenUntil: membership.frozenUntil,
    createdAt: membership.createdAt,
  };
}

export function toPublicClient(
  client: Client & { memberships?: MembershipWithPlan[] },
  now: Date,
): PublicClient {
  const current = client.memberships?.[0] ?? null;
  return {
    id: client.id,
    firstName: client.firstName,
    lastName: client.lastName,
    documentType: client.documentType,
    documentNumber: client.documentNumber,
    phone: client.phone,
    email: client.email,
    birthDate: client.birthDate,
    accessCode: client.accessCode,
    isActive: client.isActive,
    createdAt: client.createdAt,
    currentMembership: current ? toClientMembershipView(current, now) : null,
  };
}

export function toPublicClientDetail(
  client: Client & { memberships: MembershipWithPlan[] },
  now: Date,
): PublicClientDetail {
  const active =
    client.memberships.find((m) => m.status === 'ACTIVE' || m.status === 'FROZEN') ?? null;
  return {
    ...toPublicClient({ ...client, memberships: active ? [active] : [] }, now),
    memberships: client.memberships.map((m) => toClientMembershipView(m, now)),
  };
}
