import {
  ACCESS_RESULT_LABELS,
  GRACE_PERIOD_DAYS,
  UPCOMING_EXPIRATION_DAYS,
  type AccessResult,
  type AttendanceMethod,
  type DocumentType,
  type MembershipDerivedState,
} from '@crm-gym/shared';
import type { Attendance, Client, Membership, MembershipPlan } from '../prisma/client.js';
import { deriveMembershipState } from '../memberships/membership-rules.js';
import { toYmd } from '../common/utils/time.js';
import { validateAccess, type AccessDecision } from './access-rules.js';

type ClientInfo = Pick<Client, 'id' | 'firstName' | 'lastName' | 'documentType' | 'documentNumber'>;
type MembershipWithPlan = Membership & { plan: Pick<MembershipPlan, 'name'> };

function deriveState(membership: MembershipWithPlan | null, now: Date): MembershipDerivedState {
  if (!membership) return 'NONE';
  return deriveMembershipState(
    now,
    membership.endDate,
    membership.status,
    { graceDays: GRACE_PERIOD_DAYS, upcomingDays: UPCOMING_EXPIRATION_DAYS },
    membership.frozenUntil,
  );
}

// --- Candidato de check-in (validación de vigencia antes de registrar) -----
export interface CheckinMembershipView {
  id: string;
  planName: string;
  /** Vencimiento (YYYY-MM-DD, inclusive): sin desfase de zona al formatear. */
  endDate: string;
  state: MembershipDerivedState;
}

export interface CheckinCandidate {
  client: {
    id: string;
    firstName: string;
    lastName: string;
    documentType: DocumentType;
    documentNumber: string;
  };
  membership: CheckinMembershipView | null;
  decision: AccessDecision;
}

export function toCheckinCandidate(
  client: ClientInfo,
  membership: MembershipWithPlan | null,
  now: Date,
): CheckinCandidate {
  const state = deriveState(membership, now);
  return {
    client: {
      id: client.id,
      firstName: client.firstName,
      lastName: client.lastName,
      documentType: client.documentType,
      documentNumber: client.documentNumber,
    },
    membership: membership
      ? {
          id: membership.id,
          planName: membership.plan.name,
          endDate: toYmd(membership.endDate),
          state,
        }
      : null,
    decision: validateAccess(state),
  };
}

// --- Registro de asistencia -----------------------------------------------
export interface AttendanceView {
  id: string;
  clientId: string;
  clientName: string;
  documentNumber: string;
  checkedInAt: Date;
  method: AttendanceMethod;
  result: AccessResult;
  resultLabel: string;
  derivedState: string;
}

type AttendanceWithClient = Attendance & {
  client: Pick<Client, 'firstName' | 'lastName' | 'documentNumber'>;
};

export function toAttendanceView(attendance: AttendanceWithClient): AttendanceView {
  return {
    id: attendance.id,
    clientId: attendance.clientId,
    clientName: `${attendance.client.firstName} ${attendance.client.lastName}`,
    documentNumber: attendance.client.documentNumber,
    checkedInAt: attendance.checkedInAt,
    method: attendance.method,
    result: attendance.result,
    resultLabel: ACCESS_RESULT_LABELS[attendance.result],
    derivedState: attendance.derivedState,
  };
}
