import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { CollectMembershipInput, VoidPaymentInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import {
  MembershipsService,
  type PreparedAssign,
  type PreparedRenew,
} from '../memberships/memberships.service.js';
import { Prisma, type Membership } from '../prisma/client.js';
import { PrismaService, type TenantTx } from '../prisma/prisma.service.js';
import { CashService } from './cash.service.js';
import type { PaymentForReceipt, PaymentWithRelations } from './payment.view.js';

/** Includes para construir recibo / vista de pago con sus relaciones. */
const RECEIPT_INCLUDE = {
  client: { select: { firstName: true, lastName: true, documentType: true, documentNumber: true } },
  membership: { include: { plan: { select: { name: true } } } },
  collectedBy: { select: { firstName: true, lastName: true } },
} as const;

const PAYMENT_INCLUDE = {
  client: { select: { firstName: true, lastName: true, documentNumber: true } },
  membership: { include: { plan: { select: { name: true } } } },
  collectedBy: { select: { firstName: true, lastName: true } },
  voidedBy: { select: { firstName: true, lastName: true } },
} as const;

/**
 * Pagos en caja (Fase 2). El cobro es ATÓMICO: activa (ASSIGN) o extiende (RENEW)
 * una membresía y registra el pago con su recibo interno en una sola transacción
 * (`withTenant`), exigiendo caja abierta. La anulación es una corrección auditada
 * (owner/admin), sin devolución de dinero ni egreso: solo deja de contar en el
 * arqueo del turno abierto.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly memberships: MembershipsService,
    private readonly cash: CashService,
  ) {}

  async collect(
    tenantId: string,
    userId: string,
    input: CollectMembershipInput,
    canDiscount: boolean,
  ): Promise<PaymentForReceipt> {
    // Falla rápido si no hay caja abierta (se re-verifica dentro de la tx).
    await this.cash.requireOpenSession(tenantId);

    // Validación/cálculo previos, tipados por rama de operación.
    let assignPrepared: PreparedAssign | undefined;
    let renewPrepared: PreparedRenew | undefined;
    if (input.operation === 'ASSIGN') {
      assignPrepared = await this.memberships.prepareAssign(tenantId, input, canDiscount);
    } else {
      renewPrepared = await this.memberships.prepareRenew(tenantId, input, canDiscount);
    }
    const amount = (assignPrepared ?? renewPrepared)!.priceAgreed;

    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const session = await tx.cashRegisterSession.findFirst({
          where: { tenantId, status: 'OPEN' },
          select: { id: true },
        });
        if (!session) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'No hay una caja abierta. Abre la caja para cobrar.',
          });
        }

        const membership: Membership = assignPrepared
          ? await this.memberships.assignTx(tx, tenantId, userId, assignPrepared)
          : await this.memberships.renewTx(tx, tenantId, userId, renewPrepared!);

        const receiptNumber = await this.nextReceiptNumber(tx, tenantId);
        const payment = await tx.payment.create({
          data: {
            tenantId,
            cashSessionId: session.id,
            clientId: membership.clientId,
            membershipId: membership.id,
            amount: new Prisma.Decimal(amount),
            method: input.method,
            status: 'COMPLETED',
            receiptNumber,
            collectedById: userId,
          },
          include: RECEIPT_INCLUDE,
        });
        await this.audit.record(
          {
            action: 'payment.collect',
            entity: 'payment',
            entityId: payment.id,
            userId,
            metadata: {
              membershipId: membership.id,
              amount,
              method: input.method,
              receiptNumber,
              operation: input.operation,
            },
          },
          tx,
        );
        return payment;
      });
    } catch (error) {
      throw this.translate(error);
    }
  }

  /** Anula/corrige un pago del turno abierto (auditado, solo owner/admin). */
  async void(
    tenantId: string,
    userId: string,
    input: VoidPaymentInput,
  ): Promise<PaymentWithRelations> {
    const payment = await this.prisma.db.payment.findFirst({
      where: { id: input.paymentId, tenantId },
      include: { cashSession: { select: { status: true } } },
    });
    if (!payment) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Pago no encontrado.' });
    }
    if (payment.status === 'VOIDED') {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'El pago ya está anulado.' });
    }
    if (payment.cashSession.status !== 'OPEN') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No se puede anular un pago de una caja ya cerrada.',
      });
    }

    return this.prisma.withTenant(tenantId, async (tx) => {
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'VOIDED',
          voidedById: userId,
          voidedAt: new Date(),
          voidReason: input.reason,
        },
        include: PAYMENT_INCLUDE,
      });
      await this.audit.record(
        {
          action: 'payment.void',
          entity: 'payment',
          entityId: payment.id,
          userId,
          metadata: {
            amount: Number(payment.amount),
            receiptNumber: payment.receiptNumber,
            reason: input.reason,
          },
        },
        tx,
      );
      return updated;
    });
  }

  /** Historial de pagos de un cliente (para la ficha). */
  byClient(tenantId: string, clientId: string): Promise<PaymentWithRelations[]> {
    return this.prisma.db.payment.findMany({
      where: { tenantId, clientId },
      orderBy: { createdAt: 'desc' },
      include: PAYMENT_INCLUDE,
    });
  }

  private async nextReceiptNumber(tx: TenantTx, tenantId: string): Promise<number> {
    const agg = await tx.payment.aggregate({
      _max: { receiptNumber: true },
      where: { tenantId },
    });
    return (agg._max.receiptNumber ?? 0) + 1;
  }

  private translate(error: unknown): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      // Carrera rara (recibo o membresía activa simultáneos): el usuario reintenta.
      return new TRPCError({
        code: 'CONFLICT',
        message: 'No se pudo completar el cobro por un conflicto. Reintenta.',
      });
    }
    return new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'No se pudo registrar el cobro.',
    });
  }
}
