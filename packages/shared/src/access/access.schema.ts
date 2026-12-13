import { z } from 'zod';
import { optionalText } from '../internal/zod.js';
import { ATTENDANCE_METHODS } from '../domain/access.js';

/**
 * Contratos de acceso y asistencia: búsqueda/validación al ingresar, registro de
 * check-in (manual o por QR), estadísticas y listas de seguimiento (por vencer,
 * morosos, riesgo de abandono).
 */

/** Resuelve un cliente por su código de acceso (QR / lector tipo teclado). */
export const accessLookupSchema = z.object({
  accessCode: z.string().trim().min(1, 'Escanea o escribe un código de acceso.'),
});
export type AccessLookupInput = z.infer<typeof accessLookupSchema>;

/** Registra la asistencia de un cliente (tras validar vigencia). */
export const checkinSchema = z.object({
  clientId: z.string().uuid(),
  method: z.enum(ATTENDANCE_METHODS, { message: 'Método de ingreso inválido.' }),
});
export type CheckinInput = z.infer<typeof checkinSchema>;

/** Rango de fechas para estadísticas de asistencia (horas pico, frecuencia). */
export const attendanceStatsSchema = z.object({
  from: optionalText(z.coerce.date()),
  to: optionalText(z.coerce.date()),
});
export type AttendanceStatsInput = z.infer<typeof attendanceStatsSchema>;
