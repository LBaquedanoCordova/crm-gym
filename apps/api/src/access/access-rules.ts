import type { AccessResult, MembershipDerivedState } from '@crm-gym/shared';
import { ABANDONMENT_RISK_DAYS } from '@crm-gym/shared';

/**
 * Lógica de negocio pura del control de acceso (sin BD): decisión de ingreso
 * según el estado derivado de la membresía, y detección de riesgo de abandono.
 * Lógica crítica del negocio, desarrollada con TDD (ver access-rules.spec.ts).
 */

const MS_PER_DAY = 86_400_000;

export interface AccessDecision {
  result: AccessResult;
  message: string;
}

/**
 * Decide el ingreso a partir del estado derivado de la membresía (ver
 * `deriveMembershipState`):
 * - ACTIVE / UPCOMING / FROZEN → ALLOWED (membresía vigente y pagada).
 * - GRACE → GRACE: vencida dentro del período de gracia; se permite con alerta y
 *   recepción decide.
 * - EXPIRED / CANCELLED / NONE → DENIED: se alerta/bloquea.
 */
export function validateAccess(state: MembershipDerivedState): AccessDecision {
  switch (state) {
    case 'ACTIVE':
      return { result: 'ALLOWED', message: 'Membresía vigente.' };
    case 'UPCOMING':
      return { result: 'ALLOWED', message: 'Membresía vigente (próxima a vencer).' };
    case 'FROZEN':
      return { result: 'ALLOWED', message: 'Membresía congelada (vigente).' };
    case 'GRACE':
      return {
        result: 'GRACE',
        message: 'Membresía vencida dentro del período de gracia. Recepción decide el ingreso.',
      };
    case 'EXPIRED':
      return { result: 'DENIED', message: 'Membresía vencida. Renueva para ingresar.' };
    case 'CANCELLED':
      return { result: 'DENIED', message: 'Membresía anulada.' };
    case 'NONE':
    default:
      return { result: 'DENIED', message: 'El cliente no tiene una membresía vigente.' };
  }
}

export interface AbandonmentRisk {
  atRisk: boolean;
  /** Días desde la última asistencia; null si nunca asistió. */
  daysSinceLast: number | null;
}

/**
 * Riesgo de abandono: un cliente está en riesgo si lleva `thresholdDays` o más
 * sin asistir (o nunca asistió). El llamador acota la población (p. ej. clientes
 * con membresía vigente). Diferencia a granularidad de día.
 */
export function computeAbandonmentRisk(
  lastAttendanceAt: Date | null,
  now: Date,
  thresholdDays: number = ABANDONMENT_RISK_DAYS,
): AbandonmentRisk {
  if (lastAttendanceAt == null) {
    return { atRisk: true, daysSinceLast: null };
  }
  const daysSinceLast = Math.floor((now.getTime() - lastAttendanceAt.getTime()) / MS_PER_DAY);
  return { atRisk: daysSinceLast >= thresholdDays, daysSinceLast };
}
