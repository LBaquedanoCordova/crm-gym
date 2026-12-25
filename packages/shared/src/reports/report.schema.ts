import { z } from 'zod';
import { optionalText } from '../internal/zod.js';
import { EXPORT_FORMATS, REPORT_GROUP_BY, REPORT_TYPES } from '../domain/reports.js';

/**
 * Contratos de reportes: rango de fechas (filtro común a todos), agrupación del
 * reporte de ingresos y parámetros de exportación (Excel/CSV/PDF).
 */

/** Rango de fechas (filtro de reportes). Ambos extremos opcionales (default: servicio). */
export const reportRangeSchema = z.object({
  from: optionalText(z.coerce.date()),
  to: optionalText(z.coerce.date()),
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
