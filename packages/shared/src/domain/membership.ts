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

// --- Unidad de duración del plan ------------------------------------------
/**
 * Unidad de la vigencia de un plan. `MONTH` = mes(es) calendario con fin
 * inclusivo (p. ej. 1/12 → 31/12; el "mismo día del mes siguiente" el cliente ya
 * paga). `DAY` = días (el pase diario es `DAY`/1). Ver `computeEndDate`.
 */
export const PLAN_DURATION_UNITS = ['DAY', 'MONTH'] as const;
export type PlanDurationUnit = (typeof PLAN_DURATION_UNITS)[number];

export const PLAN_DURATION_UNIT_LABELS: Record<PlanDurationUnit, string> = {
  DAY: 'Días',
  MONTH: 'Meses',
};

/** Etiqueta legible de la duración de un plan (p. ej. "1 mes", "3 meses", "1 día"). */
export function planDurationLabel(unit: PlanDurationUnit, value: number): string {
  if (unit === 'MONTH') return value === 1 ? '1 mes' : `${value} meses`;
  return value === 1 ? '1 día' : `${value} días`;
}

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
 * Mínimo de días de vigencia restantes para poder congelar. Regla de negocio
 * (confirmada): solo se congela si quedan al menos estos días; con menos, no.
 * Evita congelar una membresía al borde del vencimiento (o ya vencida).
 */
export const MIN_DAYS_TO_FREEZE = 7;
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
