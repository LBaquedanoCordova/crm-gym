import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type {
  CollectMembershipInput,
  DiscountType,
  MembershipStatus,
  VoidPaymentInput,
} from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { BillingService } from '../billing/billing.service.js';
import { CommunicationService } from '../communication/communication.service.js';
import {
  MembershipsService,
  type PreparedAssign,
  type PreparedRenew,
} from '../memberships/memberships.service.js';
import { Prisma, type Membership } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CashService } from './cash.service.js';
import type { PaymentForReceipt, PaymentWithRelations } from './payment.view.js';

/**
 * Snapshot del estado de una membresía antes de una renovación, guardado en el
 * pago (`prev_membership`) para que la anulación (void) pueda restaurarlo. Fechas
 * como ISO; montos como number. Ver `snapshotMembership` / `void`.
 */
interface MembershipSnapshot {
  planId: string;
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  priceAgreed: number;
  discountType: DiscountType | null;
  discountPercent: number | null;
  frozenDaysUsed: number;
  frozenUntil: string | null;
}

function snapshotMembership(m: Membership): MembershipSnapshot {
  return {
    planId: m.planId,
    startDate: m.startDate.toISOString(),
    endDate: m.endDate.toISOString(),
    status: m.status,
    priceAgreed: Number(m.priceAgreed),
    discountType: m.discountType,
    discountPercent: m.discountPercent == null ? null : Number(m.discountPercent),
    frozenDaysUsed: m.frozenDaysUsed,
    frozenUntil: m.frozenUntil ? m.frozenUntil.toISOString() : null,
  };
}

/** Includes para construir recibo / vista de pago con sus relaciones. */
const RECEIPT_INCLUDE = {
  client: { select: { firstName: true, lastName: true, documentType: true, documentNumber: true } },
  membership: { include: { plan: { select: { name: true } } } },
  plan: { select: { name: true } },
  collectedBy: { select: { firstName: true, lastName: true } },
} as const;

const PAYMENT_INCLUDE = {
  client: { select: { firstName: true, lastName: true, documentNumber: true } },
  membership: { include: { plan: { select: { name: true } } } },
  plan: { select: { name: true } },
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
    private readonly communication: CommunicationService,
    private readonly billing: BillingService,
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

    const period = (assignPrepared ?? renewPrepared)!;

    // Outbox: la confirmación de pago se encola en la misma tx del cobro; su envío
    // asíncrono se dispara tras el commit (no bloquea la caja ni la puede tumbar).
    let confirmationMessageId: string | null = null;
    // Boleta electrónica (si Billing activo y el cliente tiene documento): mismo
    // outbox desacoplado; un fallo del OSE jamás tumba la caja.
    let invoiceId: string | null = null;
    try {
      const result = await this.prisma.withTenant(tenantId, async (tx) => {
        // Idempotencia ("pago seguro"): si ya existe un cobro con esta clave, se
        // devuelve el mismo (replay de doble-submit/reenvío) sin duplicar.
        const existing = await tx.payment.findFirst({
          where: { tenantId, idempotencyKey: input.idempotencyKey },
          include: RECEIPT_INCLUDE,
        });
        if (existing) return existing;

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

        // Snapshot del período previo ANTES de mutar la membresía en sitio (solo
        // en renovación): habilita la reversión de la membresía al anular.
        const prevSnapshot = renewPrepared
          ? snapshotMembership(renewPrepared.membership)
          : undefined;

        const membership: Membership = assignPrepared
          ? await this.memberships.assignTx(tx, tenantId, userId, assignPrepared)
          : await this.memberships.renewTx(tx, tenantId, userId, renewPrepared!);

        const receiptNumber = await this.cash.reserveReceiptNumber(tx, tenantId);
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
            idempotencyKey: input.idempotencyKey,
            planId: period.plan.id,
            periodStart: period.startDate,
            periodEnd: period.endDate,
            ...(prevSnapshot
              ? { prevMembership: prevSnapshot as unknown as Prisma.InputJsonValue }
              : {}),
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
        confirmationMessageId = await this.communication.enqueuePaymentConfirmation(tx, tenantId, {
          clientId: membership.clientId,
          planName: period.plan.name,
          amount,
          endDate: membership.endDate,
          receiptNumber,
        });
        invoiceId = await this.billing.enqueueInvoice(tx, tenantId, {
          paymentId: payment.id,
          clientId: membership.clientId,
          total: amount,
        });
        return payment;
      });
      if (confirmationMessageId) {
        await this.communication.publishSend(tenantId, confirmationMessageId);
      }
      if (invoiceId) {
        await this.billing.publishIssue(tenantId, invoiceId);
      }
      return result;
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
      include: {
        cashSession: { select: { status: true } },
        invoice: { select: { id: true, status: true } },
      },
    });
    if (!payment) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Pago no encontrado.' });
    }
    if (payment.status === 'VOIDED') {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'El pago ya está anulado.' });
    }
    // Las ventas de producto se anulan por su propio flujo (restaura stock).
    if (payment.kind === 'PRODUCT') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Esta es una venta de productos. Anúlala desde Inventario.',
      });
    }
    if (payment.cashSession.status !== 'OPEN') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No se puede anular un pago de una caja ya cerrada.',
      });
    }
    // Simetría con la anulación de ventas (sales.service): si la boleta ya fue
    // emitida, la baja ante SUNAT exige nota de crédito / comunicación de baja
    // (fase posterior) y se bloquea para no dejar estado interno↔SUNAT inconsistente.
    // La anulación no devuelve dinero; esto rige solo el documento tributario.
    if (payment.invoice?.status === 'ISSUED') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message:
          'El pago tiene una boleta emitida. La anulación ante SUNAT se gestiona por nota de crédito (fase posterior).',
      });
    }

    // La renovación es en sitio (una fila por membresía): si existe un cobro
    // posterior sobre la misma membresía, revertir este corrompería el período
    // vigente. Se exige anular primero el más reciente.
    if (payment.membershipId) {
      const later = await this.prisma.db.payment.findFirst({
        where: {
          tenantId,
          membershipId: payment.membershipId,
          status: 'COMPLETED',
          id: { not: payment.id },
          createdAt: { gt: payment.createdAt },
        },
        select: { id: true },
      });
      if (later) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Hay un cobro posterior sobre esta membresía. Anula primero el más reciente.',
        });
      }
    }

    const reverted = payment.prevMembership ? 'renew' : payment.membershipId ? 'assign' : 'none';

    return this.prisma.withTenant(tenantId, async (tx) => {
      // Compare-and-set: solo anula si sigue COMPLETED (dos anulaciones concurrentes no
      // revierten la membresía/boleta dos veces; ambas leían COMPLETED fuera de la tx).
      const voided = await tx.payment.updateMany({
        where: { id: payment.id, tenantId, status: 'COMPLETED' },
        data: {
          status: 'VOIDED',
          voidedById: userId,
          voidedAt: new Date(),
          voidReason: input.reason,
        },
      });
      if (voided.count !== 1) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'El pago ya está anulado.' });
      }

      // Reversión simétrica al cobro atómico: deshacer la membresía que activó.
      if (payment.membershipId && payment.prevMembership) {
        // Fue una RENOVACIÓN: restaura el período previo exacto (snapshot).
        const snap = payment.prevMembership as unknown as MembershipSnapshot;
        await tx.membership.update({
          where: { id: payment.membershipId },
          data: {
            planId: snap.planId,
            startDate: new Date(snap.startDate),
            endDate: new Date(snap.endDate),
            status: snap.status,
            priceAgreed: new Prisma.Decimal(snap.priceAgreed),
            discountType: snap.discountType,
            discountPercent:
              snap.discountPercent == null ? null : new Prisma.Decimal(snap.discountPercent),
            frozenDaysUsed: snap.frozenDaysUsed,
            frozenUntil: snap.frozenUntil ? new Date(snap.frozenUntil) : null,
          },
        });
      } else if (payment.membershipId) {
        // Fue una ASIGNACIÓN: anula la membresía creada (cliente sin activa).
        await tx.membership.update({
          where: { id: payment.membershipId },
          data: { status: 'CANCELLED' },
        });
      }

      // Boleta aún no emitida (PENDING/FAILED): cancélala para que el worker no la
      // emita (una boleta de un pago anulado sería incorrecta ante SUNAT). Si el worker
      // la emitió (ISSUED) entre el fast-fail y esta tx, el compare-and-set falla y se
      // aborta toda la anulación. Espejo de sales.service.void.
      if (payment.invoice) {
        const cancelled = await tx.invoice.updateMany({
          where: { id: payment.invoice.id, tenantId, status: { not: 'ISSUED' } },
          data: { status: 'VOIDED', error: null },
        });
        if (cancelled.count !== 1) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'El pago tiene una boleta emitida. La anulación ante SUNAT se gestiona por nota de crédito (fase posterior).',
          });
        }
      }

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
            membershipId: payment.membershipId,
            reverted,
          },
        },
        tx,
      );
      return tx.payment.findUniqueOrThrow({ where: { id: payment.id }, include: PAYMENT_INCLUDE });
    });
  }

  /** Historial de pagos de un cliente (para la ficha). */
  byClient(tenantId: string, clientId: string): Promise<PaymentWithRelations[]> {
    return this.prisma.db.payment.findMany({
      where: { tenantId, clientId },
      orderBy: { createdAt: 'desc' },
      include: PAYMENT_INCLUDE,
      // Cota defensiva ("always LIMIT"): la ficha muestra el historial reciente.
      take: 200,
    });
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
