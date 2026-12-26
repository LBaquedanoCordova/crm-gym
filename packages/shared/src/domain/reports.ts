/**
 * Constantes y etiquetas del dominio de reportes y dashboard (definición de
 * producto §5, §11). El frontend consume estas constantes para selects, tabs y
 * botones de exportación, sin literales sueltos.
 */

// --- Tipo de reporte ------------------------------------------------------
/**
 * Reportes del lanzamiento (producto §11). Inventory llega en Fase 4 (se agrega su
 * reporte entonces). REVENUE y CASH son financieros (gateados por `report:financial`).
 */
export const REPORT_TYPES = [
  'REVENUE',
  'CLIENTS',
  'DELINQUENCY',
  'ATTENDANCE',
  'RETENTION',
  'CASH',
  'COMPARATIVE',
  'INVENTORY',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  REVENUE: 'Ingresos',
  CLIENTS: 'Clientes',
  DELINQUENCY: 'Morosidad',
  ATTENDANCE: 'Asistencia',
  RETENTION: 'Retención',
  CASH: 'Caja',
  COMPARATIVE: 'Comparativo',
  INVENTORY: 'Inventario',
};

/**
 * Reportes que dependen de un módulo opcional: solo tienen sentido si ese módulo
 * está activo para el negocio (el frontend oculta su pestaña si no lo está).
 */
export const MODULE_REPORT_TYPES: Partial<Record<ReportType, 'inventory' | 'billing'>> = {
  INVENTORY: 'inventory',
};

/**
 * Reportes financieros: solo owner/admin (producto §6: recepción no los ve). El
 * comparativo (§167) incluye ingresos, por lo que también es financiero.
 */
export const FINANCIAL_REPORT_TYPES: readonly ReportType[] = ['REVENUE', 'CASH', 'COMPARATIVE'];

export function isFinancialReport(type: ReportType): boolean {
  return FINANCIAL_REPORT_TYPES.includes(type);
}

// --- Agrupación temporal (reporte de ingresos y comparativos) -------------
export const REPORT_GROUP_BY = ['DAY', 'WEEK', 'MONTH'] as const;
export type ReportGroupBy = (typeof REPORT_GROUP_BY)[number];

export const REPORT_GROUP_BY_LABELS: Record<ReportGroupBy, string> = {
  DAY: 'Día',
  WEEK: 'Semana',
  MONTH: 'Mes',
};

// --- Formato de exportación -----------------------------------------------
export const EXPORT_FORMATS = ['XLSX', 'CSV', 'PDF'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_FORMAT_LABELS: Record<ExportFormat, string> = {
  XLSX: 'Excel',
  CSV: 'CSV',
  PDF: 'PDF',
};

/** Extensión y MIME por formato de exportación (para la descarga en el front). */
export const EXPORT_FORMAT_META: Record<ExportFormat, { extension: string; mimeType: string }> = {
  XLSX: {
    extension: 'xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  CSV: { extension: 'csv', mimeType: 'text/csv' },
  PDF: { extension: 'pdf', mimeType: 'application/pdf' },
};
