/**
 * Utilidades de fecha para la zona horaria de Lima (Perú, UTC-5 fijo, sin horario
 * de verano). Los vencimientos y el "día de hoy" del negocio se calculan en hora
 * de Lima, aunque el servidor corra en UTC.
 */
const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000;

/**
 * Día calendario actual de Lima como medianoche UTC (compatible con las columnas
 * `@db.Date` y con las funciones puras de membership-rules).
 */
export function limaToday(now: Date = new Date()): Date {
  const lima = new Date(now.getTime() - LIMA_OFFSET_MS);
  return new Date(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate()));
}

/**
 * Instante UTC real en que el reloj de Lima marca las 00:00 del día de `now`.
 * Útil para acotar por "hoy" sobre columnas timestamp (p. ej. asistencias),
 * a diferencia de `limaToday` (pensado para columnas `@db.Date`).
 */
export function limaDayStartUtc(now: Date = new Date()): Date {
  const lima = new Date(now.getTime() - LIMA_OFFSET_MS);
  const wallMidnight = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate());
  return new Date(wallMidnight + LIMA_OFFSET_MS);
}

/** Hora del día (0–23) de un instante en la zona de Lima. */
export function limaHour(date: Date): number {
  return new Date(date.getTime() - LIMA_OFFSET_MS).getUTCHours();
}

/** Día de la semana (0=domingo … 6=sábado) de un instante en la zona de Lima. */
export function limaWeekday(date: Date): number {
  return new Date(date.getTime() - LIMA_OFFSET_MS).getUTCDay();
}
