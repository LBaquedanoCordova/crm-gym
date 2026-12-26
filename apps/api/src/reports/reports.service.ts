import { Injectable } from '@nestjs/common';
import {
  PAYMENT_METHODS,
  type PaymentMethod,
  type ReportExportInput,
  type ReportRangeInput,
  type RevenueReportInput,
} from '@crm-gym/shared';
import { AccessService } from '../access/access.service.js';
import {
  limaDayEndUtc,
  limaDayStartUtc,
  limaMonthStartUtc,
  limaToday,
} from '../common/utils/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { bucketRevenue, computeComparison, computeRetention } from './report-calcs.js';
import { buildReportExport } from './export/export.js';
import type {
  AttendanceReportView,
  CashReportView,
  ClientsReportView,
  ComparativeReportView,
  DashboardView,
  DelinquencyReportView,
  RetentionReportView,
  RevenueByMethod,
  RevenueReportView,
  ReportExportView,
} from './reports.view.js';

/** Rango normalizado (con valores por defecto: últimos 30 días). */
interface Range {
  from: Date;
  to: Date;
}

/**
 * Reportes y dashboard (Fase 3). Consultas agregadas por negocio (RLS) con filtro
 * de rango de fechas; montos `Decimal→number`; fechas y "hoy/este mes" en hora de
 * Lima. La exportación (Excel/CSV/PDF) se entrega en base64 por tRPC. Los reportes
 * financieros (ingresos, caja) se gatean por rol en el router.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  // --- Dashboard de KPIs -----------------------------------------------------

  /**
   * KPIs en tiempo real para la pantalla de inicio. `includeFinancial` controla los
   * montos de ingresos (null para recepción, que no ve reportes financieros).
   */
  async dashboard(tenantId: string, includeFinancial: boolean): Promise<DashboardView> {
    const now = new Date();
    const todayStart = limaDayStartUtc(now);
    const monthStart = limaMonthStartUtc(now);

    const [
      revenueToday,
      revenueMonth,
      activeClients,
      newClientsMonth,
      follow,
      openSessions,
      stats,
    ] = await Promise.all([
      includeFinancial
        ? this.sumPayments(tenantId, { from: todayStart, to: now })
        : Promise.resolve(null),
      includeFinancial
        ? this.sumPayments(tenantId, { from: monthStart, to: now })
        : Promise.resolve(null),
      this.prisma.db.membership.count({
        where: { tenantId, status: { in: ['ACTIVE', 'FROZEN'] } },
      }),
      this.prisma.db.client.count({ where: { tenantId, createdAt: { gte: monthStart } } }),
      this.access.followUp(tenantId),
      this.prisma.db.cashRegisterSession.count({ where: { tenantId, status: 'OPEN' } }),
      this.access.stats(tenantId, { from: todayStart, to: now }),
    ]);

    return {
      date: toDay(now),
      revenueToday,
      revenueMonth,
      activeClients,
      newClientsMonth,
      attendancesToday: stats.total,
      upcomingExpirations: follow.upcoming.length,
      overdueCount: follow.overdue.length,
      cashOpen: openSessions > 0,
      occupancyByHour: stats.byHour,
    };
  }

  // --- Reportes --------------------------------------------------------------

  /** Reporte de ingresos: total, por método y serie temporal (día/semana/mes). */
  async revenue(tenantId: string, input: RevenueReportInput): Promise<RevenueReportView> {
    const range = this.resolveRange(input);
    const payments = await this.prisma.db.payment.findMany({
      where: { tenantId, status: 'COMPLETED', createdAt: { gte: range.from, lte: range.to } },
      select: { amount: true, method: true, createdAt: true },
    });

    const rows = payments.map((p) => ({
      amount: Number(p.amount),
      method: p.method as PaymentMethod,
      createdAt: p.createdAt,
    }));
    const byMethod = emptyByMethod();
    let total = 0;
    for (const row of rows) {
      byMethod[row.method] += row.amount;
      total += row.amount;
    }
    for (const method of PAYMENT_METHODS) byMethod[method] = round2(byMethod[method]);

    return {
      from: range.from,
      to: range.to,
      groupBy: input.groupBy,
      total: round2(total),
      byMethod,
      series: bucketRevenue(rows, input.groupBy),
    };
  }

  /** Reporte de clientes: altas de clientes y membresías, padrón activo actual. */
  async clients(tenantId: string, input: ReportRangeInput): Promise<ClientsReportView> {
    const range = this.resolveRange(input);
    const [newClients, newMemberships, activeClients] = await Promise.all([
      this.prisma.db.client.count({
        where: { tenantId, createdAt: { gte: range.from, lte: range.to } },
      }),
      this.prisma.db.membership.count({
        where: { tenantId, createdAt: { gte: range.from, lte: range.to } },
      }),
      this.prisma.db.membership.count({
        where: { tenantId, status: { in: ['ACTIVE', 'FROZEN'] } },
      }),
    ]);
    return { from: range.from, to: range.to, newClients, newMemberships, activeClients };
  }

  /** Reporte de morosidad: snapshot actual (reutiliza las listas de seguimiento). */
  async delinquency(tenantId: string): Promise<DelinquencyReportView> {
    const follow = await this.access.followUp(tenantId);
    return {
      upcomingCount: follow.upcoming.length,
      overdueCount: follow.overdue.length,
      atRiskCount: follow.atRisk.length,
      overdue: follow.overdue.map((i) => ({
        clientCode: i.clientCode,
        clientName: i.clientName,
        planName: i.planName,
        endDate: i.endDate,
        state: i.state,
      })),
    };
  }

  /** Reporte de asistencia: totales y distribución (horas pico, día de semana). */
  async attendance(tenantId: string, input: ReportRangeInput): Promise<AttendanceReportView> {
    const range = this.resolveRange(input);
    const stats = await this.access.stats(tenantId, { from: range.from, to: range.to });
    return {
      from: stats.from,
      to: stats.to,
      total: stats.total,
      byHour: stats.byHour,
      byWeekday: stats.byWeekday,
    };
  }

  /** Reporte de retención/abandono: vigentes al inicio que siguen vigentes al final. */
  async retention(tenantId: string, input: ReportRangeInput): Promise<RetentionReportView> {
    const range = this.resolveRange(input);
    const fromDay = limaToday(range.from);
    const toDayDate = limaToday(range.to);
    const [startIds, endIds] = await Promise.all([
      this.activeClientIdsAt(tenantId, fromDay),
      this.activeClientIdsAt(tenantId, toDayDate),
    ]);
    const result = computeRetention(startIds, endIds);
    return { from: range.from, to: range.to, ...result };
  }

  /** Reporte de caja: turnos cerrados en el rango con ingresos, egresos y arqueo. */
  async cash(tenantId: string, input: ReportRangeInput): Promise<CashReportView> {
    const range = this.resolveRange(input);
    const sessions = await this.prisma.db.cashRegisterSession.findMany({
      where: { tenantId, status: 'CLOSED', openedAt: { gte: range.from, lte: range.to } },
      orderBy: { openedAt: 'desc' },
    });
    const sessionIds = sessions.map((s) => s.id);

    const [incomeGroups, expenseGroups] = await Promise.all([
      sessionIds.length
        ? this.prisma.db.payment.groupBy({
            by: ['cashSessionId'],
            where: { tenantId, status: 'COMPLETED', cashSessionId: { in: sessionIds } },
            _sum: { amount: true },
          })
        : Promise.resolve([]),
      sessionIds.length
        ? this.prisma.db.cashExpense.groupBy({
            by: ['cashSessionId'],
            where: { tenantId, cashSessionId: { in: sessionIds } },
            _sum: { amount: true },
          })
        : Promise.resolve([]),
    ]);
    const incomeBy = new Map(
      incomeGroups.map((g) => [g.cashSessionId, Number(g._sum.amount ?? 0)]),
    );
    const expenseBy = new Map(
      expenseGroups.map((g) => [g.cashSessionId, Number(g._sum.amount ?? 0)]),
    );

    let totalIncome = 0;
    let totalExpenses = 0;
    const rows = sessions.map((s) => {
      const income = incomeBy.get(s.id) ?? 0;
      const expenses = expenseBy.get(s.id) ?? 0;
      totalIncome += income;
      totalExpenses += expenses;
      return {
        sessionId: s.id,
        openedAt: s.openedAt,
        closedAt: s.closedAt,
        openingAmount: Number(s.openingAmount),
        income: round2(income),
        expenses: round2(expenses),
        expectedCash: s.expectedCashAmount == null ? null : Number(s.expectedCashAmount),
        countedCash: s.countedCashAmount == null ? null : Number(s.countedCashAmount),
        difference: s.difference == null ? null : Number(s.difference),
      };
    });

    return {
      from: range.from,
      to: range.to,
      totalIncome: round2(totalIncome),
      totalExpenses: round2(totalExpenses),
      sessions: rows,
    };
  }

  /**
   * Reporte comparativo (producto §167): el rango seleccionado frente al período
   * anterior equivalente (misma duración, inmediatamente previo). Compara ingresos,
   * nuevos clientes, nuevas membresías y asistencias. Reutiliza las agregaciones ya
   * existentes para cada ventana.
   */
  async comparative(tenantId: string, input: ReportRangeInput): Promise<ComparativeReportView> {
    const current = this.resolveRange(input);
    const previous = this.previousRange(current);

    const [metricsCurrent, metricsPrevious] = await Promise.all([
      this.periodMetrics(tenantId, current),
      this.periodMetrics(tenantId, previous),
    ]);

    const metrics = PERIOD_METRICS.map(({ key, label }) => {
      const value = metricsCurrent[key];
      const prev = metricsPrevious[key];
      return { key, label, current: value, previous: prev, ...computeComparison(value, prev) };
    });

    return {
      from: current.from,
      to: current.to,
      previousFrom: previous.from,
      previousTo: previous.to,
      metrics,
    };
  }

  // --- Exportación (Excel/CSV/PDF) → base64 ----------------------------------

  /**
   * Genera el reporte pedido y lo serializa al formato elegido. Devuelve el archivo
   * en base64 (entrega por tRPC; el front decodifica y descarga). `includeFinancial`
   * se valida en el router (los financieros requieren `report:financial`).
   */
  async export(tenantId: string, input: ReportExportInput): Promise<ReportExportView> {
    const data = await this.dataForExport(tenantId, input);
    return buildReportExport(input.type, input.format, data, this.resolveRange(input));
  }

  private async dataForExport(tenantId: string, input: ReportExportInput): Promise<unknown> {
    switch (input.type) {
      case 'REVENUE':
        return this.revenue(tenantId, { ...input, groupBy: input.groupBy ?? 'DAY' });
      case 'CLIENTS':
        return this.clients(tenantId, input);
      case 'DELINQUENCY':
        return this.delinquency(tenantId);
      case 'ATTENDANCE':
        return this.attendance(tenantId, input);
      case 'RETENTION':
        return this.retention(tenantId, input);
      case 'CASH':
        return this.cash(tenantId, input);
      case 'COMPARATIVE':
        return this.comparative(tenantId, input);
    }
  }

  // --- helpers ----------------------------------------------------------------

  /** Suma de pagos COMPLETED en un rango (por `createdAt`). */
  private async sumPayments(tenantId: string, range: Range): Promise<number> {
    const agg = await this.prisma.db.payment.aggregate({
      _sum: { amount: true },
      where: { tenantId, status: 'COMPLETED', createdAt: { gte: range.from, lte: range.to } },
    });
    return round2(Number(agg._sum.amount ?? 0));
  }

  /**
   * Métricas de un período para el reporte comparativo: ingresos, nuevos clientes,
   * nuevas membresías y asistencias. Reutiliza las mismas fuentes que los demás
   * reportes, de modo que el comparativo y los reportes individuales nunca divergen.
   */
  private async periodMetrics(
    tenantId: string,
    range: Range,
  ): Promise<Record<PeriodMetricKey, number>> {
    const createdAt = { gte: range.from, lte: range.to };
    const [revenue, newClients, newMemberships, stats] = await Promise.all([
      this.sumPayments(tenantId, range),
      this.prisma.db.client.count({ where: { tenantId, createdAt } }),
      this.prisma.db.membership.count({ where: { tenantId, createdAt } }),
      this.access.stats(tenantId, { from: range.from, to: range.to }),
    ]);
    return { revenue, newClients, newMemberships, attendances: stats.total };
  }

  /**
   * Período anterior equivalente: misma duración que `range`, terminando justo antes
   * de su inicio. `[from − span − 1ms, from − 1ms]`, con `span = to − from`. Así dos
   * rangos consecutivos no se solapan ni dejan hueco.
   */
  private previousRange(range: Range): Range {
    const span = range.to.getTime() - range.from.getTime();
    const to = new Date(range.from.getTime() - 1);
    const from = new Date(range.from.getTime() - span - 1);
    return { from, to };
  }

  /** Clientes con membresía vigente en un día dado (no anulada, D dentro de vigencia). */
  private async activeClientIdsAt(tenantId: string, day: Date): Promise<string[]> {
    const rows = await this.prisma.db.membership.findMany({
      where: {
        tenantId,
        status: { not: 'CANCELLED' },
        startDate: { lte: day },
        endDate: { gte: day },
      },
      select: { clientId: true },
      distinct: ['clientId'],
    });
    return rows.map((r) => r.clientId);
  }

  /**
   * Normaliza el rango a instantes UTC que delimitan días calendario de **Lima**:
   * `from` = 00:00 del día Lima indicado; `to` = 23:59:59.999 del día Lima indicado
   * (inclusive). Las entradas son `YYYY-MM-DD` (date-only); sin ellas, el default es
   * los últimos 30 días calendario de Lima hasta hoy. Así el filtro es coherente con
   * el resto del sistema y no depende de la zona del navegador.
   */
  private resolveRange(input: ReportRangeInput): Range {
    const now = new Date();
    const to = input.to ? limaDayEndUtc(ymdAnchor(input.to)) : limaDayEndUtc(now);
    const from = input.from
      ? limaDayStartUtc(ymdAnchor(input.from))
      : new Date(limaDayStartUtc(now).getTime() - 29 * 86_400_000);
    return { from, to };
  }
}

/**
 * Ancla un `YYYY-MM-DD` a las 12:00 UTC de ese día: ese instante cae siempre dentro
 * del mismo día calendario de Lima (12:00 UTC = 07:00 Lima), de modo que
 * `limaDayStartUtc`/`limaDayEndUtc` deriven los límites del día correcto sin desfase.
 */
function ymdAnchor(ymd: string): Date {
  return new Date(`${ymd}T12:00:00.000Z`);
}

/** Claves de las métricas del reporte comparativo. */
type PeriodMetricKey = 'revenue' | 'newClients' | 'newMemberships' | 'attendances';

/** Métricas comparadas (clave + etiqueta), en el orden en que se muestran. */
const PERIOD_METRICS: { key: PeriodMetricKey; label: string }[] = [
  { key: 'revenue', label: 'Ingresos (S/)' },
  { key: 'newClients', label: 'Nuevos clientes' },
  { key: 'newMemberships', label: 'Nuevas membresías' },
  { key: 'attendances', label: 'Asistencias' },
];

function emptyByMethod(): RevenueByMethod {
  const result = {} as RevenueByMethod;
  for (const method of PAYMENT_METHODS) result[method] = 0;
  return result;
}

function toDay(date: Date): string {
  return limaToday(date).toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
