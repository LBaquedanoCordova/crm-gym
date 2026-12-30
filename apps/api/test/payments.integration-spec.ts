import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { ClientsModule } from '../src/clients/clients.module.js';
import { ClientsService } from '../src/clients/clients.service.js';
import { MembershipsModule } from '../src/memberships/memberships.module.js';
import { PlansService } from '../src/memberships/plans.service.js';
import { PaymentsModule } from '../src/payments/payments.module.js';
import { CashService } from '../src/payments/cash.service.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de Caja/Pagos contra Postgres real: cobro atómico (activa la
 * membresía + recibo), caja obligatoria, arqueo que cuadra, anulación que deja
 * de contar y aislamiento RLS.
 */
describe('Payments/Cash (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let cash: CashService;
  let payments: PaymentsService;
  let plans: PlansService;
  let clients: ClientsService;
  let prisma: PrismaService;
  let tenantId = '';
  let userId = '';
  let planId = '';
  let docSeq = 20_000_000;

  async function newClient(): Promise<string> {
    const documentNumber = String(++docSeq);
    const client = await runWithTenant(tenantId, () =>
      clients.create(tenantId, userId, {
        firstName: 'Socio',
        lastName: documentNumber,
        documentType: 'DNI',
        documentNumber,
      }),
    );
    return client.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppConfigModule,
        PrismaModule,
        AuditModule,
        ClientsModule,
        MembershipsModule,
        PaymentsModule,
      ],
    }).compile();
    await moduleRef.init();
    cash = moduleRef.get(CashService);
    payments = moduleRef.get(PaymentsService);
    plans = moduleRef.get(PlansService);
    clients = moduleRef.get(ClientsService);
    prisma = moduleRef.get(PrismaService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'pay' });
    tenantId = t.tenantId;
    userId = t.userId;
    createdTenants.push(t.tenantId);

    const plan = await runWithTenant(tenantId, () =>
      plans.create(tenantId, userId, {
        name: 'Mensual',
        kind: 'TIME_BASED',
        durationUnit: 'MONTH',
        durationValue: 1,
        price: 100,
        isActive: true,
      }),
    );
    planId = plan.id;
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('exige una caja abierta para cobrar', async () => {
    const clientId = await newClient();
    await expect(
      runWithTenant(tenantId, () =>
        payments.collect(
          tenantId,
          userId,
          { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
          false,
        ),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('abre caja, cobra (activa membresía + recibo), rechaza segunda apertura y el arqueo cuadra', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 100 }));

    await expect(
      runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 50 })),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const clientId = await newClient();
    const payment = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
        false,
      ),
    );
    expect(payment.receiptNumber).toBeGreaterThan(0);
    expect(Number(payment.amount)).toBe(100);

    // La membresía quedó activa.
    const membership = await runWithTenant(tenantId, () =>
      prisma.db.membership.findFirst({ where: { clientId } }),
    );
    expect(membership?.status).toBe('ACTIVE');

    await runWithTenant(tenantId, () =>
      cash.registerExpense(tenantId, userId, { amount: 30, reason: 'Compra de agua' }),
    );

    const summary = await runWithTenant(tenantId, () => cash.currentSummary(tenantId));
    // esperado = apertura(100) + efectivo(100) − egreso(30)
    expect(summary?.summary.expectedCash).toBe(170);

    const closed = await runWithTenant(tenantId, () =>
      cash.close(tenantId, userId, { countedCashAmount: 170 }),
    );
    expect(closed.status).toBe('CLOSED');
    expect(Number(closed.difference)).toBe(0);
  });

  it('un cobro encola la confirmación de pago (outbox PENDING) en la misma transacción', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const documentNumber = String(++docSeq);
    const client = await runWithTenant(tenantId, () =>
      clients.create(tenantId, userId, {
        firstName: 'Con',
        lastName: documentNumber,
        documentType: 'DNI',
        documentNumber,
        phone: '987654321',
      }),
    );
    await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        {
          operation: 'ASSIGN',
          clientId: client.id,
          planId,
          method: 'CASH',
          idempotencyKey: randomUUID(),
        },
        false,
      ),
    );
    const messages = await runWithTenant(tenantId, () =>
      prisma.db.communicationMessage.findMany({
        where: { clientId: client.id, type: 'PAYMENT_CONFIRMATION' },
      }),
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe('PENDING');
    expect(messages[0].toPhone).toBe('51987654321');
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 100 }));
  });

  it('un pago anulado deja de contar en el arqueo', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const clientId = await newClient();
    const payment = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
        false,
      ),
    );

    let summary = await runWithTenant(tenantId, () => cash.currentSummary(tenantId));
    expect(summary?.summary.expectedCash).toBe(100);

    await runWithTenant(tenantId, () =>
      payments.void(tenantId, userId, { paymentId: payment.id, reason: 'Monto equivocado' }),
    );

    summary = await runWithTenant(tenantId, () => cash.currentSummary(tenantId));
    expect(summary?.summary.expectedCash).toBe(0);

    const closed = await runWithTenant(tenantId, () =>
      cash.close(tenantId, userId, { countedCashAmount: 0 }),
    );
    expect(Number(closed.difference)).toBe(0);
  });

  it('idempotencia: un segundo cobro con la misma clave no duplica', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const clientId = await newClient();
    const input = {
      operation: 'ASSIGN' as const,
      clientId,
      planId,
      method: 'CASH' as const,
      idempotencyKey: randomUUID(),
    };
    const first = await runWithTenant(tenantId, () =>
      payments.collect(tenantId, userId, input, false),
    );
    const second = await runWithTenant(tenantId, () =>
      payments.collect(tenantId, userId, input, false),
    );
    expect(second.id).toBe(first.id);
    expect(second.receiptNumber).toBe(first.receiptNumber);
    const all = await runWithTenant(tenantId, () =>
      prisma.db.payment.findMany({ where: { clientId } }),
    );
    expect(all).toHaveLength(1);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 100 }));
  });

  it('anular una asignación deja la membresía anulada (cliente sin activa)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const clientId = await newClient();
    const payment = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
        false,
      ),
    );
    await runWithTenant(tenantId, () =>
      payments.void(tenantId, userId, { paymentId: payment.id, reason: 'Cliente equivocado' }),
    );
    const membership = await runWithTenant(tenantId, () =>
      prisma.db.membership.findFirst({ where: { clientId } }),
    );
    expect(membership?.status).toBe('CANCELLED');
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
  });

  it('anular una renovación restaura el período previo de la membresía', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const clientId = await newClient();
    await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
        false,
      ),
    );
    const membership = await runWithTenant(tenantId, () =>
      prisma.db.membership.findFirstOrThrow({ where: { clientId } }),
    );
    const renewPayment = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        {
          operation: 'RENEW',
          membershipId: membership.id,
          planId,
          method: 'CASH',
          idempotencyKey: randomUUID(),
        },
        false,
      ),
    );
    const afterRenew = await runWithTenant(tenantId, () =>
      prisma.db.membership.findFirstOrThrow({ where: { id: membership.id } }),
    );
    expect(afterRenew.endDate.getTime()).toBeGreaterThan(membership.endDate.getTime());

    await runWithTenant(tenantId, () =>
      payments.void(tenantId, userId, {
        paymentId: renewPayment.id,
        reason: 'Renovación equivocada',
      }),
    );
    const restored = await runWithTenant(tenantId, () =>
      prisma.db.membership.findFirstOrThrow({ where: { id: membership.id } }),
    );
    expect(restored.endDate.getTime()).toBe(membership.endDate.getTime());
    expect(restored.status).toBe('ACTIVE');
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 200 }));
  });

  it('no permite anular un pago de una caja ya cerrada', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const clientId = await newClient();
    const payment = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
        false,
      ),
    );
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 100 }));

    await expect(
      runWithTenant(tenantId, () =>
        payments.void(tenantId, userId, { paymentId: payment.id, reason: 'Tarde' }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('cerrar una caja ya cerrada falla (no hay caja abierta)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
    await expect(
      runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 })),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('cobros consecutivos reservan recibos sin huecos vía el contador por tenant (C3)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const clientA = await newClient();
    const clientB = await newClient();
    const a = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        {
          operation: 'ASSIGN',
          clientId: clientA,
          planId,
          method: 'CASH',
          idempotencyKey: randomUUID(),
        },
        false,
      ),
    );
    const b = await runWithTenant(tenantId, () =>
      payments.collect(
        tenantId,
        userId,
        {
          operation: 'ASSIGN',
          clientId: clientB,
          planId,
          method: 'CASH',
          idempotencyKey: randomUUID(),
        },
        false,
      ),
    );
    // Correlativos consecutivos, sin huecos.
    expect(b.receiptNumber).toBe(a.receiptNumber + 1);
    // El contador por tenant quedó en el siguiente número a reservar.
    const settings = await owner.tenantSettings.findUniqueOrThrow({ where: { tenantId } });
    expect(settings.receiptNextNumber).toBe(b.receiptNumber + 1);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 200 }));
  });

  it('dos cobros concurrentes reservan recibos consecutivos sin colisión (contador atómico)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const c1 = await newClient();
    const c2 = await newClient();
    const collect = (clientId: string) =>
      runWithTenant(tenantId, () =>
        payments.collect(
          tenantId,
          userId,
          { operation: 'ASSIGN', clientId, planId, method: 'CASH', idempotencyKey: randomUUID() },
          false,
        ),
      );
    const [a, b] = await Promise.all([collect(c1), collect(c2)]);
    // Dos recibos distintos y consecutivos, sin P2002 por el índice único.
    expect(a.receiptNumber).not.toBe(b.receiptNumber);
    expect(Math.abs(a.receiptNumber - b.receiptNumber)).toBe(1);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 200 }));
  });

  /**
   * Fix A (Fase 4): la anulación de un cobro de MEMBRESÍA debe acompañar a su boleta,
   * con la misma simetría que la anulación de ventas. Tenant propio con Billing activo
   * para no acoplar con los casos de arqueo de arriba.
   */
  describe('anulación de cobro de membresía con boleta (Billing activo)', () => {
    let billTenant = '';
    let billUser = '';
    let billPlanId = '';
    let billDocSeq = 70_000_000;

    async function billClient(): Promise<string> {
      const documentNumber = String(++billDocSeq);
      const client = await runWithTenant(billTenant, () =>
        clients.create(billTenant, billUser, {
          firstName: 'Boleta',
          lastName: documentNumber,
          documentType: 'DNI',
          documentNumber,
        }),
      );
      return client.id;
    }

    async function collectWithInvoice(): Promise<{ paymentId: string; invoiceId: string }> {
      const clientId = await billClient();
      const payment = await runWithTenant(billTenant, () =>
        payments.collect(
          billTenant,
          billUser,
          {
            operation: 'ASSIGN',
            clientId,
            planId: billPlanId,
            method: 'CASH',
            idempotencyKey: randomUUID(),
          },
          false,
        ),
      );
      const invoice = await runWithTenant(billTenant, () =>
        prisma.db.invoice.findFirstOrThrow({ where: { paymentId: payment.id } }),
      );
      return { paymentId: payment.id, invoiceId: invoice.id };
    }

    beforeAll(async () => {
      const t = await createTenantWithUser(owner, { slugPrefix: 'pay-bill' });
      billTenant = t.tenantId;
      billUser = t.userId;
      createdTenants.push(t.tenantId);
      await owner.tenantSettings.upsert({
        where: { tenantId: billTenant },
        create: {
          tenantId: billTenant,
          billingEnabled: true,
          billingRuc: '20123456789',
          billingSeries: 'B001',
        },
        update: { billingEnabled: true, billingRuc: '20123456789' },
      });
      const plan = await runWithTenant(billTenant, () =>
        plans.create(billTenant, billUser, {
          name: 'Mensual',
          kind: 'TIME_BASED',
          durationUnit: 'MONTH',
          durationValue: 1,
          price: 100,
          isActive: true,
        }),
      );
      billPlanId = plan.id;
      await runWithTenant(billTenant, () => cash.open(billTenant, billUser, { openingAmount: 0 }));
    });

    it('un cobro con Billing activo encola la boleta PENDING (outbox)', async () => {
      const { invoiceId } = await collectWithInvoice();
      const invoice = await runWithTenant(billTenant, () =>
        prisma.db.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
      );
      expect(invoice.status).toBe('PENDING');
    });

    it('anular el cobro cancela una boleta PENDING (el worker ya no la emite)', async () => {
      const { paymentId, invoiceId } = await collectWithInvoice();
      await runWithTenant(billTenant, () =>
        payments.void(billTenant, billUser, { paymentId, reason: 'Cobro equivocado' }),
      );
      const [payment, invoice] = await Promise.all([
        runWithTenant(billTenant, () =>
          prisma.db.payment.findUniqueOrThrow({ where: { id: paymentId } }),
        ),
        runWithTenant(billTenant, () =>
          prisma.db.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
        ),
      ]);
      expect(payment.status).toBe('VOIDED');
      expect(invoice.status).toBe('VOIDED');
    });

    it('rechaza anular un cobro cuya boleta ya fue EMITIDA (ISSUED → nota de crédito)', async () => {
      const { paymentId, invoiceId } = await collectWithInvoice();
      await owner.invoice.update({
        where: { id: invoiceId },
        data: { status: 'ISSUED', series: 'B001', number: 999, issuedAt: new Date() },
      });
      await expect(
        runWithTenant(billTenant, () =>
          payments.void(billTenant, billUser, { paymentId, reason: 'Intento tardío' }),
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      // El pago sigue COMPLETED (no se anuló).
      const payment = await runWithTenant(billTenant, () =>
        prisma.db.payment.findUniqueOrThrow({ where: { id: paymentId } }),
      );
      expect(payment.status).toBe('COMPLETED');
    });
  });

  it('RLS: otro tenant no ve cajas ni pagos', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'pay-x' });
    createdTenants.push(other.tenantId);
    const [sessions, otherPayments] = await Promise.all([
      runWithTenant(other.tenantId, () => prisma.db.cashRegisterSession.findMany()),
      runWithTenant(other.tenantId, () => prisma.db.payment.findMany()),
    ]);
    expect(sessions).toHaveLength(0);
    expect(otherPayments).toHaveLength(0);
  });
});
