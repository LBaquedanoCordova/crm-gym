import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import {
  isFinancialReport,
  reportExportSchema,
  reportRangeSchema,
  revenueReportSchema,
} from '@crm-gym/shared';
import { can } from '../common/authz/permissions.js';
import { actionProcedure, router } from '../trpc/trpc.js';
import { ReportsService } from './reports.service.js';

/**
 * Router de reportes y dashboard (Fase 3). Los reportes financieros (ingresos,
 * caja) exigen `report:financial` (recepción no los ve, producto §6); el resto,
 * `report:read`; la exportación, `report:export` (y `report:financial` si el
 * reporte exportado es financiero).
 */
@Injectable()
export class ReportsRouter {
  constructor(private readonly reports: ReportsService) {}

  build() {
    return router({
      // Dashboard de KPIs. Los montos financieros se incluyen solo con report:financial.
      dashboard: actionProcedure('report:read').query(({ ctx }) =>
        this.reports.dashboard(ctx.user.tenantId, can(ctx.user.role, 'report:financial')),
      ),

      // Reporte de ingresos (financiero).
      revenue: actionProcedure('report:financial')
        .input(revenueReportSchema)
        .query(({ ctx, input }) => this.reports.revenue(ctx.user.tenantId, input)),

      // Reporte de clientes.
      clients: actionProcedure('report:read')
        .input(reportRangeSchema)
        .query(({ ctx, input }) => this.reports.clients(ctx.user.tenantId, input)),

      // Reporte de morosidad (snapshot actual).
      delinquency: actionProcedure('report:read').query(({ ctx }) =>
        this.reports.delinquency(ctx.user.tenantId),
      ),

      // Reporte de asistencia.
      attendance: actionProcedure('report:read')
        .input(reportRangeSchema)
        .query(({ ctx, input }) => this.reports.attendance(ctx.user.tenantId, input)),

      // Reporte de retención/abandono.
      retention: actionProcedure('report:read')
        .input(reportRangeSchema)
        .query(({ ctx, input }) => this.reports.retention(ctx.user.tenantId, input)),

      // Reporte de caja (financiero).
      cash: actionProcedure('report:financial')
        .input(reportRangeSchema)
        .query(({ ctx, input }) => this.reports.cash(ctx.user.tenantId, input)),

      // Reporte comparativo por período (financiero: incluye ingresos, producto §167).
      comparative: actionProcedure('report:financial')
        .input(reportRangeSchema)
        .query(({ ctx, input }) => this.reports.comparative(ctx.user.tenantId, input)),

      // Reporte de inventario (Fase 4, operativo). La columna de ingresos por
      // producto solo se incluye con report:financial.
      inventory: actionProcedure('report:read')
        .input(reportRangeSchema)
        .query(({ ctx, input }) =>
          this.reports.inventory(ctx.user.tenantId, input, can(ctx.user.role, 'report:financial')),
        ),

      // Exportación (Excel/CSV/PDF) → base64. Los reportes financieros requieren
      // además report:financial.
      export: actionProcedure('report:export')
        .input(reportExportSchema)
        .mutation(({ ctx, input }) => {
          if (isFinancialReport(input.type) && !can(ctx.user.role, 'report:financial')) {
            throw new TRPCError({
              code: 'FORBIDDEN',
              message: 'No tienes permiso para exportar reportes financieros.',
            });
          }
          return this.reports.export(
            ctx.user.tenantId,
            input,
            can(ctx.user.role, 'report:financial'),
          );
        }),
    });
  }
}
