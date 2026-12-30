import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { BillingModule } from '../src/billing/billing.module.js';
import { BillingService } from '../src/billing/billing.service.js';
import { LogInvoiceProvider } from '../src/billing/invoice.provider.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Stub del proveedor OSE controlable: permite simular aceptación o fallo/timeout para
 * ejercitar reintentos, el estado FAILED y la idempotencia sin red real.
 */
class StubInvoiceProvider {
  mode: 'ok' | 'fail' = 'ok';
  calls = 0;
  emitBoleta(input: {
    idempotencyKey: string;
    boleta: { series: string; number: number };
  }): Promise<{ providerInvoiceId: string; cdr: unknown }> {
    this.calls += 1;
    if (this.mode === 'fail') {
      return Promise.reject(new Error('OSE no disponible (simulado)'));
    }
    return Promise.resolve({
      providerInvoiceId: `stub:${input.idempotencyKey}`,
      cdr: { status: 'ACCEPTED', ref: `${input.boleta.series}-${input.boleta.number}` },
    });
  }
}

/**
 * Integración de Facturación (Fase 4) contra Postgres real: emisión del outbox
 * (PENDING→ISSUED), resiliencia (fallo del OSE → FAILED + relanza para reintento),
 * idempotencia (no re-emite una ISSUED) e integridad del correlativo (serie-número
 * atómico y sin huecos aunque falle una emisión).
 */
describe('Billing (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  const stub = new StubInvoiceProvider();
  let billing: BillingService;
  let prisma: PrismaService;
  let tenantId = '';
  let userId = '';
  let sessionId = '';
  let receiptSeq = 0;

  /** Crea un Payment (membresía) + su Invoice PENDING, devolviendo el invoiceId. */
  async function makePendingInvoice(total: number): Promise<string> {
    const payment = await owner.payment.create({
      data: {
        tenantId,
        cashSessionId: sessionId,
        amount: total,
        method: 'CASH',
        status: 'COMPLETED',
        kind: 'MEMBERSHIP',
        receiptNumber: ++receiptSeq,
      },
    });
    const invoice = await owner.invoice.create({
      data: {
        tenantId,
        paymentId: payment.id,
        status: 'PENDING',
        clientDocumentType: 'DNI',
        clientDocument: '12345678',
        clientName: 'Cliente Demo',
        total,
      },
    });
    return invoice.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, BillingModule],
    })
      .overrideProvider(LogInvoiceProvider)
      .useValue(stub)
      .compile();
    await moduleRef.init();
    billing = moduleRef.get(BillingService);
    prisma = moduleRef.get(PrismaService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'bill' });
    tenantId = t.tenantId;
    userId = t.userId;
    createdTenants.push(t.tenantId);

    await owner.tenantSettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        billingEnabled: true,
        billingRuc: '20123456789',
        billingLegalName: 'Gimnasio Demo SAC',
        billingSeries: 'B001',
        billingNextNumber: 1,
      },
      update: {
        billingEnabled: true,
        billingRuc: '20123456789',
        billingSeries: 'B001',
        billingNextNumber: 1,
      },
    });
    const session = await owner.cashRegisterSession.create({
      data: { tenantId, status: 'OPEN', openingAmount: 0 },
    });
    sessionId = session.id;
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('emite una boleta PENDING → ISSUED asignando el correlativo (B001-1)', async () => {
    stub.mode = 'ok';
    const invoiceId = await makePendingInvoice(100);
    await billing.issue(tenantId, invoiceId);

    const invoice = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
    );
    expect(invoice.status).toBe('ISSUED');
    expect(invoice.series).toBe('B001');
    expect(invoice.number).toBe(1);
    expect(invoice.providerInvoiceId).toContain('stub:');
    expect(invoice.issuedAt).not.toBeNull();
  });

  it('es idempotente: reemitir una ISSUED no vuelve a llamar al OSE ni cambia el número', async () => {
    const invoice = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findFirstOrThrow({ where: { tenantId, status: 'ISSUED' } }),
    );
    const callsBefore = stub.calls;
    await billing.issue(tenantId, invoice.id);
    expect(stub.calls).toBe(callsBefore);
    const again = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findUniqueOrThrow({ where: { id: invoice.id } }),
    );
    expect(again.number).toBe(invoice.number);
  });

  it('un fallo del OSE deja la boleta FAILED con su número reservado y relanza para reintento', async () => {
    const before = await owner.tenantSettings.findUniqueOrThrow({ where: { tenantId } });
    stub.mode = 'fail';
    const invoiceId = await makePendingInvoice(50);

    await expect(billing.issue(tenantId, invoiceId)).rejects.toThrow();

    const invoice = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
    );
    expect(invoice.status).toBe('FAILED');
    expect(invoice.error).toContain('OSE');
    // El número se reserva en la boleta ANTES de llamar al OSE (fuera de la tx): el
    // reintento reusa el mismo número ya enviado, sin descuadre con SUNAT ni hueco.
    expect(invoice.number).toBe(2);
    const after = await owner.tenantSettings.findUniqueOrThrow({ where: { tenantId } });
    expect(after.billingNextNumber).toBe(before.billingNextNumber + 1);
  });

  it('al recuperarse el OSE, reintentar emite reusando el MISMO número reservado sin huecos (B001-2)', async () => {
    const failed = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findFirstOrThrow({ where: { tenantId, status: 'FAILED' } }),
    );
    stub.mode = 'ok';
    await billing.issue(tenantId, failed.id);
    const invoice = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findUniqueOrThrow({ where: { id: failed.id } }),
    );
    expect(invoice.status).toBe('ISSUED');
    expect(invoice.number).toBe(2);
  });

  it('sin RUC configurado marca FAILED sin relanzar (error de configuración)', async () => {
    await owner.tenantSettings.update({ where: { tenantId }, data: { billingRuc: null } });
    const invoiceId = await makePendingInvoice(30);
    await expect(billing.issue(tenantId, invoiceId)).resolves.toBeUndefined();
    const invoice = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
    );
    expect(invoice.status).toBe('FAILED');
    expect(invoice.error).toContain('RUC');
    await owner.tenantSettings.update({
      where: { tenantId },
      data: { billingRuc: '20123456789' },
    });
  });

  it('enqueueInvoice no crea boleta si la facturación está apagada o no hay cliente', async () => {
    // Sin cliente → recibo interno (null) aunque la facturación esté activa.
    const payment = await owner.payment.create({
      data: {
        tenantId,
        cashSessionId: sessionId,
        amount: 10,
        method: 'CASH',
        status: 'COMPLETED',
        kind: 'PRODUCT',
        receiptNumber: ++receiptSeq,
      },
    });
    const noClient = await runWithTenant(tenantId, () =>
      prisma.withTenant(tenantId, (tx) =>
        billing.enqueueInvoice(tx, tenantId, { paymentId: payment.id, clientId: null, total: 10 }),
      ),
    );
    expect(noClient).toBeNull();

    // Facturación apagada → null.
    await owner.tenantSettings.update({ where: { tenantId }, data: { billingEnabled: false } });
    const payment2 = await owner.payment.create({
      data: {
        tenantId,
        cashSessionId: sessionId,
        amount: 10,
        method: 'CASH',
        status: 'COMPLETED',
        kind: 'PRODUCT',
        receiptNumber: ++receiptSeq,
      },
    });
    const off = await runWithTenant(tenantId, () =>
      prisma.withTenant(tenantId, (tx) =>
        billing.enqueueInvoice(tx, tenantId, {
          paymentId: payment2.id,
          clientId: null,
          total: 10,
        }),
      ),
    );
    expect(off).toBeNull();
    await owner.tenantSettings.update({ where: { tenantId }, data: { billingEnabled: true } });
  });

  it('retry solo aplica a boletas FAILED y las devuelve a PENDING', async () => {
    const invoiceId = await makePendingInvoice(70);
    await owner.invoice.update({
      where: { id: invoiceId },
      data: { status: 'FAILED', error: 'x' },
    });
    const retried = await runWithTenant(tenantId, () => billing.retry(tenantId, userId, invoiceId));
    expect(retried.status).toBe('PENDING');

    // Una ISSUED no se puede reintentar.
    const issued = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findFirstOrThrow({ where: { tenantId, status: 'ISSUED' } }),
    );
    await expect(
      runWithTenant(tenantId, () => billing.retry(tenantId, userId, issued.id)),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('RLS: otro tenant no ve las boletas del primero', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'bill-x' });
    createdTenants.push(other.tenantId);
    const visible = await runWithTenant(other.tenantId, () => prisma.db.invoice.findMany());
    expect(visible).toHaveLength(0);
  });

  /**
   * updateConfig valida la activación contra el RUC del payload (no contra el previo),
   * de modo que nunca quede billingEnabled=true con billingRuc=null (estado que haría
   * fallar toda boleta). Tenant propio para no acoplar con los casos de emisión.
   */
  describe('updateConfig: activar facturación exige RUC en el payload', () => {
    let cfgTenant = '';
    let cfgUser = '';

    beforeAll(async () => {
      const t = await createTenantWithUser(owner, { slugPrefix: 'bill-cfg' });
      cfgTenant = t.tenantId;
      cfgUser = t.userId;
      createdTenants.push(t.tenantId);
    });

    it('rechaza activar sin RUC en el formulario (PRECONDITION_FAILED)', async () => {
      await expect(
        runWithTenant(cfgTenant, () =>
          billing.updateConfig(cfgTenant, cfgUser, { billingEnabled: true, series: 'B001' }),
        ),
      ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    });

    it('activa con RUC en el formulario y lo persiste', async () => {
      const view = await runWithTenant(cfgTenant, () =>
        billing.updateConfig(cfgTenant, cfgUser, {
          billingEnabled: true,
          ruc: '20123456789',
          series: 'B001',
        }),
      );
      expect(view.billingEnabled).toBe(true);
      expect(view.ruc).toBe('20123456789');
    });

    it('no borra el RUC en silencio: reenviar activo sin RUC falla y conserva el guardado', async () => {
      await expect(
        runWithTenant(cfgTenant, () =>
          billing.updateConfig(cfgTenant, cfgUser, { billingEnabled: true, series: 'B001' }),
        ),
      ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
      const row = await owner.tenantSettings.findUniqueOrThrow({ where: { tenantId: cfgTenant } });
      expect(row.billingRuc).toBe('20123456789');
      expect(row.billingEnabled).toBe(true);
    });
  });
});
