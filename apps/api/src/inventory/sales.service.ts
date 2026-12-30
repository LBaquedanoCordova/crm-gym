import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { SellProductsInput, VoidSaleInput } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { BillingService } from '../billing/billing.service.js';
import { CashService } from '../payments/cash.service.js';
import { ModulesService } from '../platform/modules.service.js';
import { Prisma } from '../prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildSaleLines,
  InventoryRuleError,
  saleTotal,
  type ProductInfo,
} from './inventory-rules.js';
import {
  toSaleReceiptView,
  type PaymentSaleReceipt,
  type SaleReceiptView,
} from './inventory.view.js';

/** Include para construir el recibo de la venta desde el Payment. */
const SALE_RECEIPT_INCLUDE = {
  client: { select: { firstName: true, lastName: true } },
  collectedBy: { select: { firstName: true, lastName: true } },
  productSale: { include: { items: true } },
  invoice: { select: { id: true } },
} as const;

/**
 * Venta de productos en caja (Fase 4, módulo Inventory). La venta es ATÓMICA y
 * reutiliza toda la infraestructura de caja de Fase 2: exige caja abierta, descuenta
 * stock de forma anti-carrera, registra un `Payment` (`kind=PRODUCT`) con su recibo
 * correlativo y "quién cobró", y —si Billing está activo y el cliente tiene
 * documento— encola la boleta electrónica (outbox, tras el commit). La anulación
 * restaura el stock de forma simétrica (owner/admin, caja abierta).
 */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cash: CashService,
    private readonly modules: ModulesService,
    private readonly billing: BillingService,
  ) {}

  async sell(tenantId: string, userId: string, input: SellProductsInput): Promise<SaleReceiptView> {
    await this.modules.requireEnabled(tenantId, 'inventory');
    // Falla rápido si no hay caja abierta (se re-verifica dentro de la tx).
    await this.cash.requireOpenSession(tenantId);

    let invoiceId: string | null = null;
    try {
      const result = await this.prisma.withTenant(tenantId, async (tx) => {
        // Idempotencia ("pago seguro"): replay de doble-submit devuelve el mismo recibo.
        const existing = await tx.payment.findFirst({
          where: { tenantId, idempotencyKey: input.idempotencyKey, kind: 'PRODUCT' },
          include: SALE_RECEIPT_INCLUDE,
        });
        if (existing) return existing as PaymentSaleReceipt;

        const session = await tx.cashRegisterSession.findFirst({
          where: { tenantId, status: 'OPEN' },
          select: { id: true },
        });
        if (!session) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'No hay una caja abierta. Abre la caja para vender.',
          });
        }

        // Si se indicó cliente, validar que exista (snapshot del documento lo hace billing).
        if (input.clientId) {
          const client = await tx.client.findFirst({
            where: { id: input.clientId, tenantId },
            select: { id: true },
          });
          if (!client) {
            throw new TRPCError({ code: 'NOT_FOUND', message: 'Cliente no encontrado.' });
          }
        }

        const productIds = [...new Set(input.items.map((i) => i.productId))];
        const products = await tx.product.findMany({ where: { tenantId, id: { in: productIds } } });
        const productMap = new Map<string, ProductInfo>(
          products.map((p) => [
            p.id,
            {
              id: p.id,
              name: p.name,
              price: Number(p.price),
              stock: p.stock,
              isActive: p.isActive,
            },
          ]),
        );

        // Valida existencia/actividad/stock y arma líneas con snapshot de precio.
        const lines = buildSaleLines(input.items, productMap);
        const total = saleTotal(lines);

        // Descuento de stock ATÓMICO y anti-carrera: el predicado `stock >= qty`
        // evita sobreventa concurrente sin lock explícito (count !== 1 → insuficiente).
        for (const line of lines) {
          const updated = await tx.product.updateMany({
            where: { id: line.productId, tenantId, stock: { gte: line.quantity } },
            data: { stock: { decrement: line.quantity } },
          });
          if (updated.count !== 1) {
            throw new InventoryRuleError(
              'INSUFFICIENT_STOCK',
              `Stock insuficiente de "${line.productName}".`,
              line.productName,
            );
          }
        }

        const receiptNumber = await this.cash.reserveReceiptNumber(tx, tenantId);
        const payment = await tx.payment.create({
          data: {
            tenantId,
            cashSessionId: session.id,
            clientId: input.clientId ?? null,
            amount: new Prisma.Decimal(total),
            method: input.method,
            status: 'COMPLETED',
            kind: 'PRODUCT',
            receiptNumber,
            idempotencyKey: input.idempotencyKey,
            collectedById: userId,
            productSale: {
              create: {
                tenantId,
                items: {
                  create: lines.map((line) => ({
                    tenantId,
                    productId: line.productId,
                    productName: line.productName,
                    quantity: line.quantity,
                    unitPrice: new Prisma.Decimal(line.unitPrice),
                    lineTotal: new Prisma.Decimal(line.lineTotal),
                  })),
                },
              },
            },
          },
        });

        await this.audit.record(
          {
            action: 'sale.create',
            entity: 'payment',
            entityId: payment.id,
            userId,
            metadata: {
              total,
              method: input.method,
              receiptNumber,
              items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
            },
          },
          tx,
        );

        // Outbox: encola la boleta en la misma tx (su emisión es asíncrona).
        invoiceId = await this.billing.enqueueInvoice(tx, tenantId, {
          paymentId: payment.id,
          clientId: input.clientId ?? null,
          total,
        });

        return tx.payment.findUniqueOrThrow({
          where: { id: payment.id },
          include: SALE_RECEIPT_INCLUDE,
        }) as unknown as Promise<PaymentSaleReceipt>;
      });

      // Dispara la emisión de la boleta tras el commit (no bloquea la caja).
      if (invoiceId) await this.billing.publishIssue(tenantId, invoiceId);

      return toSaleReceiptView(await result);
    } catch (error) {
      throw this.translate(error);
    }
  }

  /**
   * Anula una venta del turno abierto: restaura stock (auditado, owner/admin). Es una
   * corrección de datos ya registrados, así que NO exige el módulo activo: si el negocio
   * apagó Inventario después de vender, debe poder corregir una venta antigua.
   */
  async void(tenantId: string, userId: string, input: VoidSaleInput): Promise<SaleReceiptView> {
    const payment = await this.prisma.db.payment.findFirst({
      where: { id: input.paymentId, tenantId, kind: 'PRODUCT' },
      include: {
        cashSession: { select: { status: true } },
        productSale: { include: { items: true } },
        invoice: { select: { id: true, status: true } },
      },
    });
    if (!payment || !payment.productSale) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Venta no encontrada.' });
    }
    if (payment.status === 'VOIDED') {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'La venta ya está anulada.' });
    }
    if (payment.cashSession.status !== 'OPEN') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'No se puede anular una venta de una caja ya cerrada.',
      });
    }
    // Si la boleta ya fue emitida, la anulación ante SUNAT exige nota de crédito /
    // comunicación de baja (fase posterior): se bloquea para no dejar datos inconsistentes.
    // (Fast-fail; la verificación autoritativa es el compare-and-set dentro de la tx.)
    if (payment.invoice?.status === 'ISSUED') {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message:
          'La venta tiene una boleta emitida. La anulación ante SUNAT se gestiona por nota de crédito (fase posterior).',
      });
    }

    const items = payment.productSale.items;
    return this.prisma.withTenant(tenantId, async (tx) => {
      // Compare-and-set: solo anula si sigue COMPLETED. Evita que dos anulaciones
      // concurrentes restauren el stock dos veces (ambas leían COMPLETED fuera de la tx).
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
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'La venta ya está anulada.' });
      }

      // Cancela la boleta PENDING/FAILED para que el worker no la emita; si el worker la
      // emitió (ISSUED) entre el fast-fail y esta tx, el compare-and-set falla y se aborta
      // toda la anulación (no se restaura stock ni se anula el pago). Espejo de payments.void.
      if (payment.invoice) {
        const cancelled = await tx.invoice.updateMany({
          where: { id: payment.invoice.id, tenantId, status: { not: 'ISSUED' } },
          data: { status: 'VOIDED', error: null },
        });
        if (cancelled.count !== 1) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'La boleta se emitió mientras se anulaba. La baja ante SUNAT se gestiona por nota de crédito (fase posterior).',
          });
        }
      }

      // Reversión simétrica a la venta: restaura el stock descontado (una sola vez).
      for (const item of items) {
        await tx.product.updateMany({
          where: { id: item.productId, tenantId },
          data: { stock: { increment: item.quantity } },
        });
      }

      await this.audit.record(
        {
          action: 'sale.void',
          entity: 'payment',
          entityId: payment.id,
          userId,
          metadata: {
            total: Number(payment.amount),
            receiptNumber: payment.receiptNumber,
            reason: input.reason,
            restored: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          },
        },
        tx,
      );

      const refreshed = (await tx.payment.findUniqueOrThrow({
        where: { id: payment.id },
        include: SALE_RECEIPT_INCLUDE,
      })) as unknown as PaymentSaleReceipt;
      return toSaleReceiptView(refreshed);
    });
  }

  /** Historial de ventas de un cliente (para la ficha). Lectura gateada por módulo. */
  async byClient(tenantId: string, clientId: string): Promise<SaleReceiptView[]> {
    await this.modules.requireEnabled(tenantId, 'inventory');
    const payments = await this.prisma.db.payment.findMany({
      where: { tenantId, clientId, kind: 'PRODUCT' },
      orderBy: { createdAt: 'desc' },
      include: SALE_RECEIPT_INCLUDE,
      // Cota defensiva ("always LIMIT"): la ficha muestra el historial reciente.
      take: 200,
    });
    return (payments as unknown as PaymentSaleReceipt[]).map(toSaleReceiptView);
  }

  private translate(error: unknown): TRPCError {
    if (error instanceof TRPCError) return error;
    if (error instanceof InventoryRuleError) {
      return new TRPCError({ code: 'BAD_REQUEST', message: error.message });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new TRPCError({
        code: 'CONFLICT',
        message: 'No se pudo completar la venta por un conflicto. Reintenta.',
      });
    }
    return new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'No se pudo registrar la venta.',
    });
  }
}
