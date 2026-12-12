import type { MembershipDerivedState, MembershipStatus } from '@crm-gym/shared';

/**
 * Lógica de negocio pura de membresías (sin BD): cálculo de vencimiento, estado
 * derivado (vigente / por vencer / gracia / vencido), congelamiento (extiende el
 * vencimiento, máx. por período) y renovación. Es lógica crítica del negocio del
 * gimnasio, desarrollada con TDD (ver membership-rules.spec.ts).
 *
 * Todas las fechas se tratan a granularidad de DÍA en UTC, acorde a las columnas
 * `@db.Date` (sin hora). El llamador provee `now` (p. ej. el día local de Lima),
 * de modo que estas funciones son deterministas y testeables.
 */

const MS_PER_DAY = 86_400_000;

/** Medianoche UTC del día de `date` (descarta la hora). */
function utcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Nueva fecha (medianoche UTC) desplazada `days` días. */
export function addDays(date: Date, days: number): Date {
  return new Date(utcDay(date) + days * MS_PER_DAY);
}

/** Diferencia en días entre `a` y `b` (a - b), a nivel de día. */
export function diffDays(a: Date, b: Date): number {
  return Math.round((utcDay(a) - utcDay(b)) / MS_PER_DAY);
}

/**
 * Fecha de vencimiento (último día válido, inclusive) de una membresía que inicia
 * en `startDate` y dura `durationDays` días. Un pase diario (1 día) vence el mismo
 * día de inicio; un plan de 30 días desde el 1 vence el día 30.
 */
export function computeEndDate(startDate: Date, durationDays: number): Date {
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new Error('durationDays debe ser un entero >= 1.');
  }
  return addDays(startDate, durationDays - 1);
}

export interface DerivedStateOptions {
  graceDays: number;
  upcomingDays: number;
}

/**
 * Estado derivado de una membresía al momento `now` (no se almacena). CANCELLED
 * mantiene su estado. Una membresía FROZEN (pausa real) se considera congelada
 * mientras `now < frozenUntil`; alcanzado `frozenUntil` se reanuda lógicamente y
 * se deriva por fecha (auto-reanudación: el flip del estado almacenado lo hace la
 * acción manual "Reanudar" o el job diario de Fase 3). Sin `frozenUntil` (pausa
 * indefinida/legado) permanece FROZEN. Para el resto se deriva de la fecha de
 * vencimiento: por vencer (dentro del umbral, incluido el último día), en gracia
 * (días posteriores dentro del período de gracia) o vencida.
 */
export function deriveMembershipState(
  now: Date,
  endDate: Date,
  status: MembershipStatus,
  { graceDays, upcomingDays }: DerivedStateOptions,
  frozenUntil?: Date | null,
): MembershipDerivedState {
  if (status === 'CANCELLED') return 'CANCELLED';
  if (status === 'FROZEN' && (frozenUntil == null || diffDays(now, frozenUntil) < 0)) {
    return 'FROZEN';
  }

  const daysUntilExpiry = diffDays(endDate, now);
  if (daysUntilExpiry > upcomingDays) return 'ACTIVE';
  if (daysUntilExpiry >= 0) return 'UPCOMING';
  if (daysUntilExpiry >= -graceDays) return 'GRACE';
  return 'EXPIRED';
}

export interface FreezeResult {
  newEndDate: Date;
  frozenDaysUsed: number;
  /** Primer día en que la membresía vuelve a estar activa: `now + days`. */
  frozenUntil: Date;
}

/**
 * Aplica una pausa (congelamiento real): la membresía queda pausada desde `now`
 * durante `days` días (vuelve a estar activa en `frozenUntil = now + days`) y su
 * vencimiento se extiende por los mismos `days` (los días de pausa no se pierden).
 * Acumula el total usado en el período. Rechaza días no positivos o que superen
 * el máximo.
 */
export function applyFreeze(
  endDate: Date,
  days: number,
  frozenDaysUsed: number,
  maxPerPeriod: number,
  now: Date,
): FreezeResult {
  if (!Number.isInteger(days) || days < 1) {
    throw new Error('Los días a congelar deben ser un entero >= 1.');
  }
  const total = frozenDaysUsed + days;
  if (total > maxPerPeriod) {
    throw new Error(`El congelamiento supera el máximo de ${maxPerPeriod} días por período.`);
  }
  return {
    newEndDate: addDays(endDate, days),
    frozenDaysUsed: total,
    frozenUntil: addDays(now, days),
  };
}

export interface RenewalPeriod {
  startDate: Date;
  endDate: Date;
}

/**
 * Período de la renovación: si la membresía sigue vigente (`now <= currentEndDate`)
 * el nuevo período encadena tras el vencimiento actual (sin interrupción); si ya
 * venció, arranca hoy.
 */
export function computeRenewal(
  currentEndDate: Date,
  now: Date,
  durationDays: number,
): RenewalPeriod {
  const stillValid = diffDays(now, currentEndDate) <= 0;
  const startDate = stillValid ? addDays(currentEndDate, 1) : new Date(utcDay(now));
  return { startDate, endDate: computeEndDate(startDate, durationDays) };
}

/**
 * Precio acordado tras aplicar un descuento porcentual (0–100). Redondea a 2
 * decimales (soles). Sin descuento devuelve el precio base.
 */
export function applyDiscount(
  basePrice: number,
  discountPercent: number | null | undefined,
): number {
  if (discountPercent == null || discountPercent === 0) return round2(basePrice);
  if (discountPercent < 0 || discountPercent > 100) {
    throw new Error('El porcentaje de descuento debe estar entre 0 y 100.');
  }
  return round2(basePrice * (1 - discountPercent / 100));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
