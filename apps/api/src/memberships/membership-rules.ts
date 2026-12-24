import type { MembershipDerivedState, MembershipStatus, PlanDurationUnit } from '@crm-gym/shared';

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

/**
 * Nueva fecha (medianoche UTC) desplazada `months` meses calendario, con
 * *clamping* de fin de mes: si el día de origen no existe en el mes destino, se
 * usa el último día de ese mes (31/01 +1m → 28/02). Base para la vigencia mensual.
 */
export function addMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(year, month + months, 1));
  const lastDayOfTarget = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDayOfTarget)),
  );
}

/** Diferencia en días entre `a` y `b` (a - b), a nivel de día. */
export function diffDays(a: Date, b: Date): number {
  return Math.round((utcDay(a) - utcDay(b)) / MS_PER_DAY);
}

/**
 * Fecha de vencimiento (último día válido, INCLUSIVE) de una membresía que inicia
 * en `startDate` y dura `value` unidades.
 * - `MONTH`: mes(es) calendario. `endDate = addMonths(start, value) − 1 día`, de
 *   modo que en el "mismo día del mes siguiente" el cliente ya debe pagar
 *   (1/12 → 31/12; 1/02 → 28/02; 1/06 → 30/06). Absorbe 28/29/30/31 de forma
 *   natural por anclarse a meses calendario.
 * - `DAY`: `endDate = start + (value − 1)`. El pase diario (`DAY`/1) vence el mismo
 *   día de inicio.
 */
export function computeEndDate(startDate: Date, unit: PlanDurationUnit, value: number): Date {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('La duración debe ser un entero >= 1.');
  }
  if (unit === 'MONTH') {
    return addDays(addMonths(startDate, value), -1);
  }
  return addDays(startDate, value - 1);
}

/**
 * Días de vigencia restantes (de `now` a `endDate`, inclusive el día de hoy no se
 * cuenta): `endDate − now` a nivel de día. Positivo si aún vigente, 0 el último
 * día, negativo si ya venció.
 */
export function remainingDays(endDate: Date, now: Date): number {
  return diffDays(endDate, now);
}

/**
 * ¿Se puede congelar? Regla de negocio (confirmada): solo si la membresía está
 * `ACTIVE` (estado almacenado) y le quedan al menos `minRemainingDays` días de
 * vigencia (`endDate − now >= minRemainingDays`). Con menos días, no se congela.
 */
export function canFreeze(
  now: Date,
  endDate: Date,
  status: MembershipStatus,
  minRemainingDays: number,
): boolean {
  if (status !== 'ACTIVE') return false;
  return remainingDays(endDate, now) >= minRemainingDays;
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

export interface ResumeReconciliation {
  /** Vencimiento tras devolver los días de pausa no usados. */
  newEndDate: Date;
  /** Presupuesto de congelamiento usado en el período, tras la devolución. */
  frozenDaysUsed: number;
  /** Días de pausa realmente consumidos (0 … requestedDays). */
  effectiveDays: number;
}

/**
 * Reconcilia una pausa al salir de ella (reanudar, renovar o el job diario):
 * cuenta solo los días realmente pausados (`now − freezeStart`, acotado a
 * `[0, requestedDays]`) y DEVUELVE los no usados, tanto al vencimiento como al
 * presupuesto de congelamiento del período. Reanudar el mismo día ⇒ 0 usados ⇒
 * el vencimiento vuelve al original; tras consumir todos los días ⇒ sin cambios.
 * Es el contrapeso de `applyFreeze` (que pre-extiende por los días solicitados).
 */
export function reconcileResume(
  endDate: Date,
  frozenDaysUsed: number,
  requestedDays: number,
  freezeStart: Date,
  now: Date,
): ResumeReconciliation {
  const elapsed = diffDays(now, freezeStart);
  const effectiveDays = Math.min(Math.max(elapsed, 0), requestedDays);
  const unused = requestedDays - effectiveDays;
  return {
    newEndDate: addDays(endDate, -unused),
    frozenDaysUsed: frozenDaysUsed - unused,
    effectiveDays,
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
  unit: PlanDurationUnit,
  value: number,
): RenewalPeriod {
  const stillValid = diffDays(now, currentEndDate) <= 0;
  const startDate = stillValid ? addDays(currentEndDate, 1) : new Date(utcDay(now));
  return { startDate, endDate: computeEndDate(startDate, unit, value) };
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
