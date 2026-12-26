import { REPORT_TYPE_LABELS, type PaymentMethod, type ReportType } from '@crm-gym/shared';
import { toLimaMinute } from '../../common/utils/time.js';
import type {
  AttendanceReportView,
  CashReportView,
  ClientsReportView,
  ComparativeReportView,
  DelinquencyReportView,
  InventoryReportView,
  RetentionReportView,
  RevenueReportView,
} from '../reports.view.js';

/** Columna de una hoja de reporte (encabezado + clave de fila). */
export interface SheetColumn {
  header: string;
  key: string;
}

/**
 * Representación tabular, agnóstica del formato, de un reporte. Los renderizadores
 * (Excel/CSV/PDF) consumen esta estructura, así la lógica de armado es única.
 */
export interface Sheet {
  title: string;
  columns: SheetColumn[];
  rows: Record<string, string | number>[];
  summary: { label: string; value: string | number }[];
}

const WEEKDAY_LABELS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function ymd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Columnas "Métrica / Valor" para reportes de indicadores sueltos. */
const METRIC_COLUMNS: SheetColumn[] = [
  { header: 'Métrica', key: 'metric' },
  { header: 'Valor', key: 'value' },
];

/** Arma la hoja tabular de un reporte según su tipo. */
export function toSheet(type: ReportType, data: unknown, range: { from: Date; to: Date }): Sheet {
  const title = `Reporte de ${REPORT_TYPE_LABELS[type].toLowerCase()} (${ymd(range.from)} a ${ymd(range.to)})`;
  switch (type) {
    case 'REVENUE':
      return revenueSheet(title, data as RevenueReportView);
    case 'CLIENTS':
      return clientsSheet(title, data as ClientsReportView);
    case 'DELINQUENCY':
      return delinquencySheet(title, data as DelinquencyReportView);
    case 'ATTENDANCE':
      return attendanceSheet(title, data as AttendanceReportView);
    case 'RETENTION':
      return retentionSheet(title, data as RetentionReportView);
    case 'CASH':
      return cashSheet(title, data as CashReportView);
    case 'COMPARATIVE':
      return comparativeSheet(title, data as ComparativeReportView);
    case 'INVENTORY':
      return inventorySheet(title, data as InventoryReportView);
  }
}

function revenueSheet(title: string, data: RevenueReportView): Sheet {
  const methods = Object.entries(data.byMethod) as [PaymentMethod, number][];
  return {
    title,
    columns: [
      { header: 'Período', key: 'period' },
      { header: 'Ingresos (S/)', key: 'total' },
    ],
    rows: data.series.map((p) => ({ period: p.period, total: p.total })),
    summary: [
      { label: 'Total', value: data.total },
      { label: 'Membresías', value: data.byKind.membership },
      { label: 'Productos', value: data.byKind.product },
      ...methods.map(([method, value]) => ({ label: method, value })),
    ],
  };
}

function clientsSheet(title: string, data: ClientsReportView): Sheet {
  return {
    title,
    columns: METRIC_COLUMNS,
    rows: [
      { metric: 'Nuevos clientes', value: data.newClients },
      { metric: 'Nuevas membresías', value: data.newMemberships },
      { metric: 'Clientes activos (actual)', value: data.activeClients },
    ],
    summary: [],
  };
}

function delinquencySheet(title: string, data: DelinquencyReportView): Sheet {
  return {
    title,
    columns: [
      { header: 'Código', key: 'clientCode' },
      { header: 'Cliente', key: 'clientName' },
      { header: 'Plan', key: 'planName' },
      { header: 'Vencimiento', key: 'endDate' },
      { header: 'Estado', key: 'state' },
    ],
    rows: data.overdue.map((o) => ({
      clientCode: o.clientCode,
      clientName: o.clientName,
      planName: o.planName,
      endDate: o.endDate,
      state: o.state,
    })),
    summary: [
      { label: 'Por vencer', value: data.upcomingCount },
      { label: 'Morosos', value: data.overdueCount },
      { label: 'En riesgo', value: data.atRiskCount },
    ],
  };
}

function attendanceSheet(title: string, data: AttendanceReportView): Sheet {
  return {
    title,
    columns: [
      { header: 'Día de semana', key: 'weekday' },
      { header: 'Asistencias', key: 'count' },
    ],
    rows: data.byWeekday.map((w) => ({
      weekday: WEEKDAY_LABELS[w.weekday] ?? String(w.weekday),
      count: w.count,
    })),
    summary: [{ label: 'Total de asistencias', value: data.total }],
  };
}

function retentionSheet(title: string, data: RetentionReportView): Sheet {
  return {
    title,
    columns: METRIC_COLUMNS,
    rows: [
      { metric: 'Vigentes al inicio', value: data.startCount },
      { metric: 'Retenidos', value: data.retained },
      { metric: 'Abandonos', value: data.churned },
      { metric: 'Tasa de retención', value: `${Math.round(data.rate * 100)}%` },
    ],
    summary: [],
  };
}

function comparativeSheet(title: string, data: ComparativeReportView): Sheet {
  return {
    title,
    columns: [
      { header: 'Métrica', key: 'metric' },
      { header: 'Actual', key: 'current' },
      { header: 'Anterior', key: 'previous' },
      { header: 'Δ', key: 'delta' },
      { header: 'Var %', key: 'pct' },
    ],
    rows: data.metrics.map((m) => ({
      metric: m.label,
      current: m.current,
      previous: m.previous,
      delta: m.delta,
      pct: m.pct == null ? '—' : `${(m.pct * 100).toFixed(1)}%`,
    })),
    summary: [
      { label: 'Período anterior', value: `${ymd(data.previousFrom)} a ${ymd(data.previousTo)}` },
    ],
  };
}

function inventorySheet(title: string, data: InventoryReportView): Sheet {
  return {
    title,
    columns: [
      { header: 'Producto', key: 'name' },
      { header: 'Stock', key: 'stock' },
      { header: 'Umbral', key: 'threshold' },
      { header: 'Stock bajo', key: 'lowStock' },
      { header: 'Vendidos (rango)', key: 'sold' },
      { header: 'Ingresos (S/)', key: 'revenue' },
    ],
    rows: data.stock.map((s) => {
      const top = data.topProducts.find((t) => t.productId === s.productId);
      return {
        name: s.name,
        stock: s.stock,
        threshold: s.lowStockThreshold,
        lowStock: s.lowStock ? 'Sí' : 'No',
        sold: top?.quantitySold ?? 0,
        revenue: top?.revenue == null ? '' : top.revenue,
      };
    }),
    summary: [
      { label: 'Productos activos', value: data.totalProducts },
      { label: 'Con stock bajo', value: data.lowStockCount },
    ],
  };
}

function cashSheet(title: string, data: CashReportView): Sheet {
  return {
    title,
    columns: [
      { header: 'Apertura', key: 'openedAt' },
      { header: 'Cierre', key: 'closedAt' },
      { header: 'Monto inicial (S/)', key: 'opening' },
      { header: 'Ingresos (S/)', key: 'income' },
      { header: 'Egresos (S/)', key: 'expenses' },
      { header: 'Esperado (S/)', key: 'expected' },
      { header: 'Contado (S/)', key: 'counted' },
      { header: 'Diferencia (S/)', key: 'difference' },
    ],
    rows: data.sessions.map((s) => ({
      openedAt: toLimaMinute(s.openedAt),
      closedAt: s.closedAt ? toLimaMinute(s.closedAt) : '',
      opening: s.openingAmount,
      income: s.income,
      expenses: s.expenses,
      expected: s.expectedCash ?? '',
      counted: s.countedCash ?? '',
      difference: s.difference ?? '',
    })),
    summary: [
      { label: 'Total ingresos', value: data.totalIncome },
      { label: 'Total egresos', value: data.totalExpenses },
    ],
  };
}
