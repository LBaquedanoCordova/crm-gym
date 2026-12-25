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
  /** Ocupación de hoy por hora (asistencias efectivas). */
  occupancyByHour: { hour: number; count: number }[];
}

/** Reporte de ingresos: total, desglose por método y serie temporal. */
export interface RevenueReportView {
  from: Date;
  to: Date;
  groupBy: ReportGroupBy;
  total: number;
  byMethod: RevenueByMethod;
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

/** Resultado de una exportación: archivo en base64 (entrega por tRPC). */
export interface ReportExportView {
  filename: string;
  mimeType: string;
  /** Contenido del archivo en base64 (el front decodifica y descarga). */
  base64: string;
}
