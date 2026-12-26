import type { PaymentMethod, ReportGroupBy } from '@crm-gym/shared';
import type { RevenueSeriesPoint } from './report-calcs.js';

/** Totales de ingresos por método de pago. */
export type RevenueByMethod = Record<PaymentMethod, number>;

/**
 * Dashboard de KPIs en tiempo real (pantalla de inicio). Los montos financieros
 * (`revenueToday`/`revenueMonth`) son `null` para quien no tiene `report:financial`
 * (recepción). "Ventas de productos" se añade en Fase 4 (módulo Inventory).
 */
export interface DashboardView {
  /** Día de hoy en Lima (YYYY-MM-DD). */
  date: string;
  revenueToday: number | null;
  revenueMonth: number | null;
  activeClients: number;
  newClientsMonth: number;
  attendancesToday: number;
  upcomingExpirations: number;
  overdueCount: number;
  cashOpen: boolean;
  /**
   * Ingresos por venta de productos de hoy (Fase 4). `null` si el módulo Inventory
   * no está activo o quien consulta no ve montos financieros.
   */
  productRevenueToday: number | null;
  /** Ocupación de hoy por hora (asistencias efectivas). */
  occupancyByHour: { hour: number; count: number }[];
}

/** Desglose de ingresos por origen del cobro (membresías vs. productos, Fase 4). */
export interface RevenueByKind {
  membership: number;
  product: number;
}

/** Reporte de ingresos: total, desglose por método/origen y serie temporal. */
export interface RevenueReportView {
  from: Date;
  to: Date;
  groupBy: ReportGroupBy;
  total: number;
  byMethod: RevenueByMethod;
  /** Desglose membresías vs. productos (Fase 4). */
  byKind: RevenueByKind;
  series: RevenueSeriesPoint[];
}

/** Reporte de clientes: altas y estado del padrón en el rango. */
export interface ClientsReportView {
  from: Date;
  to: Date;
  newClients: number;
  newMemberships: number;
  activeClients: number;
}

/** Reporte de morosidad: snapshot actual (por vencer / morosos / riesgo). */
export interface DelinquencyReportView {
  upcomingCount: number;
  overdueCount: number;
  atRiskCount: number;
  overdue: {
    clientCode: string;
    clientName: string;
    planName: string;
    endDate: string;
    state: string;
  }[];
}

/** Reporte de asistencia: totales y distribución por hora y día de semana. */
export interface AttendanceReportView {
  from: Date;
  to: Date;
  total: number;
  byHour: { hour: number; count: number }[];
  byWeekday: { weekday: number; count: number }[];
}

/** Reporte de retención/abandono entre el inicio y el fin del rango. */
export interface RetentionReportView {
  from: Date;
  to: Date;
  startCount: number;
  retained: number;
  churned: number;
  rate: number;
}

/** Fila del reporte de caja: un turno cerrado con su arqueo. */
export interface CashReportRow {
  sessionId: string;
  openedAt: Date;
  closedAt: Date | null;
  openingAmount: number;
  income: number;
  expenses: number;
  expectedCash: number | null;
  countedCash: number | null;
  difference: number | null;
}

/** Reporte de caja: turnos cerrados en el rango con totales. */
export interface CashReportView {
  from: Date;
  to: Date;
  totalIncome: number;
  totalExpenses: number;
  sessions: CashReportRow[];
}

/** Una métrica del reporte comparativo: actual vs período anterior equivalente. */
export interface ComparativeMetric {
  /** Clave estable de la métrica (p. ej. 'revenue'). */
  key: string;
  /** Etiqueta legible (español). */
  label: string;
  /** Valor del período actual. */
  current: number;
  /** Valor del período anterior equivalente. */
  previous: number;
  /** Diferencia absoluta (actual − anterior). */
  delta: number;
  /** Variación relativa (fracción); `null` si el anterior fue 0 y el actual no. */
  pct: number | null;
}

/**
 * Reporte comparativo por período (producto §167): el rango seleccionado frente al
 * período anterior equivalente (misma duración, inmediatamente previo).
 */
export interface ComparativeReportView {
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
  metrics: ComparativeMetric[];
}

/** Fila de existencias del reporte de inventario (Fase 4). */
export interface InventoryStockRow {
  productId: string;
  name: string;
  stock: number;
  lowStockThreshold: number;
  lowStock: boolean;
}

/** Fila de "más vendidos" del reporte de inventario. `revenue` es null sin acceso financiero. */
export interface InventoryTopProductRow {
  productId: string;
  name: string;
  quantitySold: number;
  revenue: number | null;
}

/**
 * Reporte de inventario (Fase 4, módulo Inventory): niveles de stock con alerta de
 * stock bajo y productos más vendidos en el rango. La columna de ingresos por
 * producto es financiera (`report:financial`); sin ese permiso llega como `null`.
 */
export interface InventoryReportView {
  from: Date;
  to: Date;
  totalProducts: number;
  lowStockCount: number;
  stock: InventoryStockRow[];
  topProducts: InventoryTopProductRow[];
}

/** Resultado de una exportación: archivo en base64 (entrega por tRPC). */
export interface ReportExportView {
  filename: string;
  mimeType: string;
  /** Contenido del archivo en base64 (el front decodifica y descarga). */
  base64: string;
}
