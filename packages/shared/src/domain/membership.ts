/**
 * Constantes y etiquetas del dominio de membresías (definición de producto §5, §8).
 * Enums en sincronía con Prisma (`MembershipPlanKind`, `MembershipStatus`,
 * `DiscountType`). El frontend consume estas constantes para selects, badges y
 * cálculos de presentación sin literales sueltos.
 */

// --- Tipo de plan ---------------------------------------------------------
export const MEMBERSHIP_PLAN_KINDS = ['TIME_BASED', 'DAILY_PASS'] as const;
export type MembershipPlanKind = (typeof MEMBERSHIP_PLAN_KINDS)[number];

export const MEMBERSHIP_PLAN_KIND_LABELS: Record<MembershipPlanKind, string> = {
  TIME_BASED: 'Por tiempo',
  DAILY_PASS: 'Pase diario',
};

// --- Estado almacenado de la membresía ------------------------------------
export const MEMBERSHIP_STATUSES = ['ACTIVE', 'FROZEN', 'EXPIRED', 'CANCELLED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const MEMBERSHIP_STATUS_LABELS: Record<MembershipStatus, string> = {
  ACTIVE: 'Activa',
  FROZEN: 'Congelada',
  EXPIRED: 'Vencida',
  CANCELLED: 'Anulada',
};

/**
 * Estado derivado que se calcula al leer (no se almacena). En Fase 1 no hay job
 * programado que transicione estados (ese job diario 6AM es Fase 3): las listas
 * de "por vencer" y "moroso/vencido" se derivan de las fechas al consultar.
 */
export const MEMBERSHIP_DERIVED_STATES = [
  'NONE', // sin membresía
  'ACTIVE', // vigente, lejos del vencimiento
  'UPCOMING', // por vencer (dentro del umbral)
  'GRACE', // vencida pero dentro del período de gracia
  'EXPIRED', // vencida / morosa (pasado el período de gracia)
  'FROZEN', // congelada
  'CANCELLED', // anulada
] as const;
export type MembershipDerivedState = (typeof MEMBERSHIP_DERIVED_STATES)[number];

export const MEMBERSHIP_DERIVED_STATE_LABELS: Record<MembershipDerivedState, string> = {
  NONE: 'Sin membresía',
  ACTIVE: 'Activa',
  UPCOMING: 'Por vencer',
  GRACE: 'En gracia',
  EXPIRED: 'Vencida',
  FROZEN: 'Congelada',
  CANCELLED: 'Anulada',
};

// --- Descuentos -----------------------------------------------------------
export const DISCOUNT_TYPES = ['REFERRAL', 'CORPORATE', 'STUDENT'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
  REFERRAL: 'Referido',
  CORPORATE: 'Corporativo',
  STUDENT: 'Estudiante',
};

// --- Reglas de negocio (parámetros) ---------------------------------------
/** Período de gracia tras el vencimiento (definición de producto §8). */
export const GRACE_PERIOD_DAYS = 1;
/** Máximo de días de congelamiento por período (definición de producto §8). */
export const MAX_FREEZE_DAYS_PER_PERIOD = 7;
/**
 * Umbral (días antes del vencimiento) para marcar una membresía como "por vencer".
 * Valor operativo por defecto; se vuelve configurable por negocio en fase futura.
 */
export const UPCOMING_EXPIRATION_DAYS = 7;

export function membershipStatusLabel(value: string): string {
  return (MEMBERSHIP_STATUSES as readonly string[]).includes(value)
    ? MEMBERSHIP_STATUS_LABELS[value as MembershipStatus]
    : value;
}
