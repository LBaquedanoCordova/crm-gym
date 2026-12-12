import {
  GRACE_PERIOD_DAYS,
  UPCOMING_EXPIRATION_DAYS,
  type DiscountType,
  type MembershipDerivedState,
  type MembershipPlanKind,
  type MembershipStatus,
} from '@crm-gym/shared';
import type { Client, Membership, MembershipPlan } from '../prisma/client.js';
import { deriveMembershipState } from './membership-rules.js';

/** Forma pública de un plan de membresía (precio como número en soles). */
export interface PublicPlan {
  id: string;
  name: string;
  kind: MembershipPlanKind;
  durationDays: number;
  price: number;
  isActive: boolean;
  createdAt: Date;
}

export function toPublicPlan(plan: MembershipPlan): PublicPlan {
  return {
    id: plan.id,
    name: plan.name,
    kind: plan.kind,
    durationDays: plan.durationDays,
    price: Number(plan.price),
    isActive: plan.isActive,
    createdAt: plan.createdAt,
  };
}

/** Item de la lista operativa de membresías (con datos del cliente y estado derivado). */
export interface MembershipListItem {
  id: string;
  clientId: string;
  clientName: string;
  documentNumber: string;
  planName: string;
  startDate: Date;
  endDate: Date;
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
    clientName: `${membership.client.lastName}, ${membership.client.firstName}`,
    documentNumber: membership.client.documentNumber,
    planName: membership.plan.name,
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
  };
}
