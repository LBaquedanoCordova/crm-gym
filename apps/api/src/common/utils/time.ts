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

/**
 * Instante UTC real en que el reloj de Lima marca las 00:00 del primer día del mes
 * de `now`. Útil para acotar "este mes" sobre columnas timestamp (p. ej. ingresos
 * del mes en el dashboard).
 */
export function limaMonthStartUtc(now: Date = new Date()): Date {
  const lima = new Date(now.getTime() - LIMA_OFFSET_MS);
  const wallMonthStart = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), 1);
  return new Date(wallMonthStart + LIMA_OFFSET_MS);
}

/**
 * Serializa una columna de solo-fecha (`@db.Date`, que Prisma devuelve como
 * medianoche UTC) a string `YYYY-MM-DD`, sin conversión de zona. Es la forma
 * en que las *views* exponen fechas-calendario (nacimiento, vigencia) al frontend,
 * para que no sufran el desfase de 1 día al formatearse en zona de Lima.
 */
export function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Variante de `toYmd` que propaga `null`/`undefined` (columnas de fecha opcionales). */
export function toYmdOrNull(date: Date | null | undefined): string | null {
  return date == null ? null : toYmd(date);
}

/** Hora del día (0–23) de un instante en la zona de Lima. */
export function limaHour(date: Date): number {
  return new Date(date.getTime() - LIMA_OFFSET_MS).getUTCHours();
}

/** Día de la semana (0=domingo … 6=sábado) de un instante en la zona de Lima. */
export function limaWeekday(date: Date): number {
  return new Date(date.getTime() - LIMA_OFFSET_MS).getUTCDay();
}
