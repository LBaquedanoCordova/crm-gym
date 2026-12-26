import type { ReportGroupBy } from '@crm-gym/shared';

/**
 * Lógica pura de reportes (sin BD): agrupación temporal de ingresos y cálculo de
 * retención por conjuntos. Las fechas se agrupan por el día calendario de Lima
 * (UTC-5 fijo), coherente con el resto del sistema. Desarrollada con tests
 * (ver report-calcs.spec.ts).
 */

const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Partes de fecha (año/mes/día/día de semana) del instante en hora de Lima. */
function limaParts(date: Date): { year: number; month: number; day: number; weekday: number } {
  const lima = new Date(date.getTime() - LIMA_OFFSET_MS);
  return {
    year: lima.getUTCFullYear(),
    month: lima.getUTCMonth(),
    day: lima.getUTCDate(),
    weekday: lima.getUTCDay(),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Clave de agrupación temporal de un instante, en hora de Lima:
 *  - DAY: `YYYY-MM-DD`.
 *  - WEEK: `YYYY-MM-DD` del lunes de esa semana (ISO, lunes como inicio).
 *  - MONTH: `YYYY-MM`.
 * El orden lexicográfico de las claves coincide con el cronológico.
 */
export function limaBucketKey(date: Date, groupBy: ReportGroupBy): string {
  const { year, month, day, weekday } = limaParts(date);
  if (groupBy === 'MONTH') return `${year}-${pad2(month + 1)}`;
  if (groupBy === 'WEEK') {
    // Lunes de la semana: retrocede (weekday - 1) días (domingo=0 → 6 días atrás).
    const mondayOffset = (weekday + 6) % 7;
    const monday = new Date(Date.UTC(year, month, day - mondayOffset));
    return monday.toISOString().slice(0, 10);
  }
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export interface RevenueSeriesPoint {
  period: string;
  total: number;
}

/**
 * Agrupa ingresos por período (día/semana/mes), ordenados cronológicamente. Suma
 * los montos de cada bucket y redondea a 2 decimales (soles).
 */
export function bucketRevenue(
  rows: { createdAt: Date; amount: number }[],
  groupBy: ReportGroupBy,
): RevenueSeriesPoint[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = limaBucketKey(row.createdAt, groupBy);
    totals.set(key, (totals.get(key) ?? 0) + row.amount);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, total]) => ({ period, total: round2(total) }));
}

export interface RetentionResult {
  /** Clientes con membresía vigente al inicio del rango. */
  startCount: number;
  /** De ellos, cuántos siguen vigentes al final del rango. */
  retained: number;
  /** De ellos, cuántos ya no están vigentes al final (abandono). */
  churned: number;
  /** Tasa de retención (0–1); 0 si no había clientes al inicio. */
  rate: number;
}

/**
 * Retención entre dos cortes: de los clientes vigentes al inicio, qué proporción
 * sigue vigente al final. `startClientIds`/`endClientIds` son los conjuntos de
 * clientes con membresía vigente en cada corte.
 */
export function computeRetention(
  startClientIds: string[],
  endClientIds: string[],
): RetentionResult {
  const endSet = new Set(endClientIds);
  const start = new Set(startClientIds);
  let retained = 0;
  for (const id of start) {
    if (endSet.has(id)) retained += 1;
  }
  const startCount = start.size;
  const churned = startCount - retained;
  const rate = startCount === 0 ? 0 : round2(retained / startCount);
  return { startCount, retained, churned, rate };
}

export interface ComparisonResult {
  /** Diferencia absoluta (actual − anterior), redondeada a 2 decimales. */
  delta: number;
  /**
   * Variación relativa como fracción ((actual − anterior) / anterior), redondeada a
   * 4 decimales. `null` cuando el período anterior fue 0 y el actual no (crecimiento
   * indefinido, no divisible); 0 cuando ambos son 0.
   */
  pct: number | null;
}

/**
 * Compara una métrica entre el período actual y el anterior equivalente. Base de los
 * reportes comparativos por período (producto §167). No divide por cero: si el
 * anterior fue 0, la variación es `null` (o 0 si el actual también es 0).
 */
export function computeComparison(current: number, previous: number): ComparisonResult {
  const delta = round2(current - previous);
  if (previous === 0) return { delta, pct: current === 0 ? 0 : null };
  return { delta, pct: round4((current - previous) / previous) };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
