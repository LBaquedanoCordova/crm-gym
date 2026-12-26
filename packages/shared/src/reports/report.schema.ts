import { z } from 'zod';
import { optionalText } from '../internal/zod.js';
import { EXPORT_FORMATS, REPORT_GROUP_BY, REPORT_TYPES } from '../domain/reports.js';

/**
 * Contratos de reportes: rango de fechas (filtro común a todos), agrupación del
 * reporte de ingresos y parámetros de exportación (Excel/CSV/PDF).
 */

/**
 * Fecha-calendario `YYYY-MM-DD` (date-only). El backend la resuelve a los límites
 * de día de la zona de Lima (ver ReportsService.resolveRange), de modo que el rango
 * sea coherente con el resto del sistema y no dependa de la zona del navegador.
 */
const ymdDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (usa YYYY-MM-DD).');

/** Rango de fechas (filtro de reportes). Ambos extremos opcionales (default: servicio). */
export const reportRangeSchema = z.object({
  from: optionalText(ymdDate),
  to: optionalText(ymdDate),
});
export type ReportRangeInput = z.infer<typeof reportRangeSchema>;

const groupBy = z.enum(REPORT_GROUP_BY, { message: 'Agrupación inválida.' }).default('DAY');

/** Reporte de ingresos: rango + agrupación temporal (día/semana/mes). */
export const revenueReportSchema = reportRangeSchema.extend({ groupBy });
export type RevenueReportInput = z.infer<typeof revenueReportSchema>;

/** Exportación de un reporte a Excel/CSV/PDF, con el mismo filtro de rango. */
export const reportExportSchema = reportRangeSchema.extend({
  type: z.enum(REPORT_TYPES, { message: 'Tipo de reporte inválido.' }),
  format: z.enum(EXPORT_FORMATS, { message: 'Formato de exportación inválido.' }),
  groupBy: groupBy.optional(),
});
export type ReportExportInput = z.infer<typeof reportExportSchema>;
