import { Injectable } from '@nestjs/common';
import {
  cashHistorySchema,
  cashSessionIdSchema,
  closeCashSchema,
  openCashSchema,
  registerExpenseSchema,
} from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { CashService, type SessionMovements } from './cash.service.js';
import {
  toCashSessionView,
  toExpenseView,
  toPublicPayment,
  type CashSessionView,
  type ExpenseView,
  type PublicPayment,
  type SessionSummary,
} from './payment.view.js';

interface SessionMovementsView {
  session: CashSessionView;
  summary: SessionSummary;
  payments: PublicPayment[];
  expenses: ExpenseView[];
}

function toMovementsView(movements: SessionMovements): SessionMovementsView {
  return {
    session: toCashSessionView(movements.session),
    summary: movements.summary,
    payments: movements.payments.map(toPublicPayment),
    expenses: movements.expenses.map(toExpenseView),
  };
}

@Injectable()
export class CashRouter {
  constructor(private readonly cash: CashService) {}

  build() {
    return router({
      // Caja abierta actual con sus movimientos y totales (null si no hay).
      current: actionProcedure('cash:read').query(async ({ ctx }) => {
        const movements = await this.cash.currentSummary(ctx.user.tenantId);
        return movements ? toMovementsView(movements) : null;
      }),

      open: actionProcedure('cash:open')
        .input(openCashSchema)
        .mutation(async ({ ctx, input }) => {
          const session = await this.cash.open(ctx.user.tenantId, ctx.user.id, input);
          return toCashSessionView(session);
        }),

      close: actionProcedure('cash:close')
        .input(closeCashSchema)
        .mutation(async ({ ctx, input }) => {
          const session = await this.cash.close(ctx.user.tenantId, ctx.user.id, input);
          return toCashSessionView(session);
        }),

      expense: actionProcedure('cash:expense')
        .input(registerExpenseSchema)
        .mutation(async ({ ctx, input }) => {
          const expense = await this.cash.registerExpense(ctx.user.tenantId, ctx.user.id, input);
          return toExpenseView(expense);
        }),

      // Historial de turnos cerrados.
      history: actionProcedure('cash:read')
        .input(cashHistorySchema)
        .query(async ({ ctx, input }) => {
          const result = await this.cash.history(ctx.user.tenantId, input);
          return {
            items: result.items.map(toCashSessionView),
            total: result.total,
            page: result.page,
            pageSize: result.pageSize,
          };
        }),

      // Detalle de un turno (para el historial).
      session: actionProcedure('cash:read')
        .input(cashSessionIdSchema)
        .query(async ({ ctx, input }) => {
          const movements = await this.cash.getSessionMovements(ctx.user.tenantId, input.sessionId);
          return toMovementsView(movements);
        }),
    });
  }
}
