import {
  GRACE_PERIOD_DAYS,
  UPCOMING_EXPIRATION_DAYS,
  planDurationLabel,
  type DiscountType,
  type MembershipDerivedState,
  type MembershipPlanKind,
  type MembershipStatus,
  type PlanDurationUnit,
} from '@crm-gym/shared';
import { toYmd } from '../common/utils/time.js';
import type { Client, Membership, MembershipPlan } from '../prisma/client.js';
import { deriveMembershipState } from './membership-rules.js';

/** Forma pública de un plan de membresía (precio como número en soles). */
export interface PublicPlan {
  id: string;
  name: string;
  kind: MembershipPlanKind;
  /** Vigencia por unidad: MONTH = mes(es) calendario (fin inclusivo); DAY = días. */
  durationUnit: PlanDurationUnit;
  durationValue: number;
  /** Etiqueta legible de la vigencia (p. ej. "1 mes", "3 meses", "1 día"). */
  durationLabel: string;
  price: number;
  isActive: boolean;
  createdAt: Date;
}

export function toPublicPlan(plan: MembershipPlan): PublicPlan {
  return {
    id: plan.id,
    name: plan.name,
    kind: plan.kind,
    durationUnit: plan.durationUnit,
    durationValue: plan.durationValue,
    durationLabel: planDurationLabel(plan.durationUnit, plan.durationValue),
    price: Number(plan.price),
    isActive: plan.isActive,
    createdAt: plan.createdAt,
  };
}

/** Item de la lista operativa de membresías (con datos del cliente y estado derivado). */
export interface MembershipListItem {
  id: string;
  clientId: string;
  /** Código corto del cliente (C-0001), para enlazar a su ficha por URL amigable. */
  clientCode: string;
  clientName: string;
  documentNumber: string;
  planName: string;
  /** Vigencia (YYYY-MM-DD, inclusive): sin desfase de zona al formatear. */
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  state: MembershipDerivedState;
  priceAgreed: number;
  discountType: DiscountType | null;
  discountPercent: number | null;
}

type MembershipWithRelations = Membership & { plan: MembershipPlan; client: Client };

export function toMembershipListItem(
  membership: MembershipWithRelations,
  now: Date,
): MembershipListItem {
  return {
    id: membership.id,
    clientId: membership.clientId,
    clientCode: membership.client.code,
    clientName: `${membership.client.lastName}, ${membership.client.firstName}`,
    documentNumber: membership.client.documentNumber,
    planName: membership.plan.name,
    startDate: toYmd(membership.startDate),
    endDate: toYmd(membership.endDate),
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
  };
}
