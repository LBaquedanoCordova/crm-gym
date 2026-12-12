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
