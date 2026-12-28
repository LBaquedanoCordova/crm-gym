import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { CloseCashInput, OpenCashInput, RegisterExpenseInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import {
  Prisma,
  type CashExpense,
  type CashRegisterSession,
  type Payment,
  type User,
} from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';
import { computeArqueo, summarizeSession, type SessionSummary } from './cash-arqueo.js';

type Actor = Pick<User, 'firstName' | 'lastName'> | null;
export type CashSessionWithActors = CashRegisterSession & { openedBy: Actor; closedBy: Actor };
export type PaymentWithActor = Payment & { collectedBy: Actor };
export type ExpenseWithActor = CashExpense & { createdBy: Actor };

export interface SessionMovements {
  session: CashSessionWithActors;
  payments: PaymentWithActor[];
  expenses: ExpenseWithActor[];
  summary: SessionSummary;
}

const ACTOR_SELECT = { select: { firstName: true, lastName: true } } as const;

/**
 * Caja (Fase 2): apertura con monto inicial, egresos, cierre/arqueo e historial.
 * Una sola caja OPEN por tenant (reforzado por índice único parcial en BD, ver
 * migración RLS). Todas las mutaciones son atómicas con su auditoría (`withTenant`).
 */
@Injectable()
export class CashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  getOpenSession(tenantId: string): Promise<CashRegisterSession | null> {
    return this.prisma.db.cashRegisterSession.findFirst({ where: { tenantId, status: 'OPEN' } });
  }

  async requireOpenSession(tenantId: string): Promise<CashRegisterSession> {
    const session = await this.getOpenSession(tenantId);
    if (!session) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No hay una caja abierta. Abre la caja para registrar movimientos.',
      });
    }
    return session;
  }

  /**
   * Reserva de forma ATÓMICA el siguiente número de recibo interno del negocio,
   * incrementando el contador `receiptNextNumber` de `TenantSettings` DENTRO de la
   * transacción del cobro/venta. El lock de fila serializa cobros concurrentes (a
   * escala de un gimnasio es despreciable) y garantiza unicidad sin depender del
   * antiguo MAX(receiptNumber)+1 (que podía colisionar entre dos cajas). Como el
   * incremento vive en la misma transacción que crea el `Payment`, un rollback lo
   * revierte (no deja huecos). Usa `upsert` por si el negocio aún no tiene settings
   * (tenants de prueba); un negocio nuevo arranca en 1.
   */
  async reserveReceiptNumber(tx: TenantTx, tenantId: string): Promise<number> {
    const settings = await tx.tenantSettings.upsert({
      where: { tenantId },
      create: { tenantId, receiptNextNumber: 2 },
      update: { receiptNextNumber: { increment: 1 } },
      select: { receiptNextNumber: true },
    });
    return settings.receiptNextNumber - 1;
  }

  async open(tenantId: string, userId: string, input: OpenCashInput): Promise<CashRegisterSession> {
    const existing = await this.getOpenSession(tenantId);
    if (existing) {
      throw new TRPCError({
        code: 'CONFLICT',
        message: 'Ya hay una caja abierta. Ciérrala antes de abrir otra.',
      });
    }
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const session = await tx.cashRegisterSession.create({
          data: {
            tenantId,
            status: 'OPEN',
            openingAmount: new Prisma.Decimal(input.openingAmount),
            openingNotes: input.notes ?? null,
            openedById: userId,
          },
        });
        await this.audit.record(
          {
            action: 'cash.open',
            entity: 'cash_session',
            entityId: session.id,
            userId,
            metadata: { openingAmount: input.openingAmount },
          },
          tx,
        );
        return session;
      });
    } catch (error) {
      // Backstop del índice único parcial ante una carrera de aperturas.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new TRPCError({ code: 'CONFLICT', message: 'Ya hay una caja abierta.' });
      }
      throw error;
    }
  }

  async close(
    tenantId: string,
    userId: string,
    input: CloseCashInput,
  ): Promise<CashRegisterSession> {
    // Todo el cierre ocurre dentro de la transacción: se re-lee la caja abierta,
    // se computa el arqueo sobre el mismo `tx` (sin ventana para cobros/egresos
    // concurrentes) y se cierra con compare-and-set (OPEN → CLOSED) para que dos
    // cierres simultáneos no se pisen.
    return this.prisma.withTenant(tenantId, async (tx) => {
      const open = await tx.cashRegisterSession.findFirst({
        where: { tenantId, status: 'OPEN' },
      });
      if (!open) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'No hay una caja abierta para cerrar.',
        });
      }

      const summary = await this.buildSummary(tx, tenantId, open.id, open.openingAmount);
      const arqueo = computeArqueo(summary.expectedCash, input.countedCashAmount);

      const result = await tx.cashRegisterSession.updateMany({
        where: { id: open.id, status: 'OPEN' },
        data: {
          status: 'CLOSED',
          closedById: userId,
          closedAt: new Date(),
          countedCashAmount: new Prisma.Decimal(arqueo.countedCash),
          expectedCashAmount: new Prisma.Decimal(arqueo.expectedCash),
          difference: new Prisma.Decimal(arqueo.difference),
          closingNotes: input.notes ?? null,
        },
      });
      if (result.count === 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'La caja ya fue cerrada.' });
      }

      await this.audit.record(
        {
          action: 'cash.close',
          entity: 'cash_session',
          entityId: open.id,
          userId,
          metadata: {
            expectedCash: arqueo.expectedCash,
            countedCash: arqueo.countedCash,
            difference: arqueo.difference,
          },
        },
        tx,
      );
      return tx.cashRegisterSession.findUniqueOrThrow({ where: { id: open.id } });
    });
  }

  async registerExpense(
    tenantId: string,
    userId: string,
    input: RegisterExpenseInput,
  ): Promise<CashExpense> {
    const open = await this.requireOpenSession(tenantId);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const expense = await tx.cashExpense.create({
        data: {
          tenantId,
          cashSessionId: open.id,
          amount: new Prisma.Decimal(input.amount),
          reason: input.reason,
          createdById: userId,
        },
      });
      await this.audit.record(
        {
          action: 'cash.expense',
          entity: 'cash_expense',
          entityId: expense.id,
          userId,
          metadata: { amount: input.amount, reason: input.reason, cashSessionId: open.id },
        },
        tx,
      );
      return expense;
    });
  }

  /** Movimientos y totales de la caja actualmente abierta (null si no hay). */
  async currentSummary(tenantId: string): Promise<SessionMovements | null> {
    const open = await this.getOpenSession(tenantId);
    if (!open) return null;
    return this.getSessionMovements(tenantId, open.id);
  }

  /** Detalle de un turno (actores, pagos, egresos y totales). */
  async getSessionMovements(tenantId: string, sessionId: string): Promise<SessionMovements> {
    const session = await this.prisma.db.cashRegisterSession.findFirst({
      where: { id: sessionId, tenantId },
      include: { openedBy: ACTOR_SELECT, closedBy: ACTOR_SELECT },
    });
    if (!session) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Turno de caja no encontrado.' });
    }
    const [payments, expenses] = await Promise.all([
      this.prisma.db.payment.findMany({
        where: { tenantId, cashSessionId: sessionId },
        orderBy: { createdAt: 'desc' },
        include: { collectedBy: ACTOR_SELECT },
      }),
      this.prisma.db.cashExpense.findMany({
        where: { tenantId, cashSessionId: sessionId },
        orderBy: { createdAt: 'desc' },
        include: { createdBy: ACTOR_SELECT },
      }),
    ]);
    const summary = this.summaryFrom(session.openingAmount, payments, expenses);
    return { session, payments, expenses, summary };
  }

  /** Historial paginado de turnos cerrados (más reciente primero). */
  async history(
    tenantId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ): Promise<{ items: CashSessionWithActors[]; total: number; page: number; pageSize: number }> {
    const where = { tenantId, status: 'CLOSED' as const };
    const [items, total] = await Promise.all([
      this.prisma.db.cashRegisterSession.findMany({
        where,
        orderBy: { closedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { openedBy: ACTOR_SELECT, closedBy: ACTOR_SELECT },
      }),
      this.prisma.db.cashRegisterSession.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  // --- helpers --------------------------------------------------------------
  /** Totales del turno calculados sobre la transacción de cierre (consistentes). */
  private async buildSummary(
    tx: TenantTx,
    tenantId: string,
    sessionId: string,
    openingAmount: Prisma.Decimal,
  ): Promise<SessionSummary> {
    const [payments, expenses] = await Promise.all([
      tx.payment.findMany({
        where: { tenantId, cashSessionId: sessionId },
        select: { method: true, amount: true, status: true },
      }),
      tx.cashExpense.findMany({
        where: { tenantId, cashSessionId: sessionId },
        select: { amount: true },
      }),
    ]);
    return this.summaryFrom(openingAmount, payments, expenses);
  }

  private summaryFrom(
    openingAmount: Prisma.Decimal,
    payments: ReadonlyArray<{
      method: Payment['method'];
      amount: Prisma.Decimal;
      status: Payment['status'];
    }>,
    expenses: ReadonlyArray<{ amount: Prisma.Decimal }>,
  ): SessionSummary {
    return summarizeSession({
      openingAmount: Number(openingAmount),
      payments: payments.map((p) => ({
        method: p.method,
        amount: Number(p.amount),
        status: p.status,
      })),
      expenses: expenses.map((e) => ({ amount: Number(e.amount) })),
    });
  }
}
