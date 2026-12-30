import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { ReportsModule } from '../src/reports/reports.module.js';
import { ReportsService } from '../src/reports/reports.service.js';
import { MembershipsModule } from '../src/memberships/memberships.module.js';
import { MembershipsService } from '../src/memberships/memberships.service.js';
import { limaToday, toYmd } from '../src/common/utils/time.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de Reportes y normalización de membresías (Fase 3) contra Postgres
 * real: agregados de ingresos, retención, dashboard y aislamiento RLS; y el job
 * diario que marca EXPIRED y auto-reanuda pausas vencidas.
 */
describe('Reports y normalización (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let reports: ReportsService;
  let memberships: MembershipsService;
  let tenantId = '';
  let planId = '';
  let cashSessionId = '';
  let docSeq = 80_000_000;
  let receiptSeq = 0;

  const today = limaToday();
  const day = (offset: number): Date => new Date(today.getTime() + offset * 86_400_000);

  async function newClient(): Promise<{ id: string }> {
    return owner.client.create({
      data: {
        tenantId,
        code: `C-${randomUUID().slice(0, 8)}`,
        accessCode: randomUUID(),
        firstName: 'Socio',
        lastName: String(++docSeq),
        documentType: 'DNI',
        documentNumber: String(docSeq),
      },
    });
  }

  async function addPayment(clientId: string, amount: number, method: 'CASH' | 'YAPE' | 'PLIN') {
    await owner.payment.create({
      data: {
        tenantId,
        cashSessionId,
        clientId,
        amount,
        method,
        status: 'COMPLETED',
        receiptNumber: ++receiptSeq,
        createdAt: new Date(),
      },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, ReportsModule, MembershipsModule],
    }).compile();
    await moduleRef.init();
    reports = moduleRef.get(ReportsService);
    memberships = moduleRef.get(MembershipsService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'rep' });
    tenantId = t.tenantId;
    createdTenants.push(t.tenantId);

    const plan = await owner.membershipPlan.create({
      data: {
        tenantId,
        name: 'Mensual',
        kind: 'TIME_BASED',
        durationUnit: 'MONTH',
        durationValue: 1,
        price: 100,
      },
    });
    planId = plan.id;

    const session = await owner.cashRegisterSession.create({
      data: { tenantId, status: 'OPEN', openingAmount: 100 },
    });
    cashSessionId = session.id;
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('revenue: total, desglose por método y serie', async () => {
    const client = await newClient();
    await addPayment(client.id, 100, 'CASH');
    await addPayment(client.id, 50, 'YAPE');

    const report = await runWithTenant(tenantId, () =>
      reports.revenue(tenantId, { groupBy: 'DAY' }),
    );
    expect(report.total).toBe(150);
    expect(report.byMethod.CASH).toBe(100);
    expect(report.byMethod.YAPE).toBe(50);
    expect(report.byMethod.PLIN).toBe(0);
    expect(report.series.reduce((sum, p) => sum + p.total, 0)).toBe(150);
  });

  it('dashboard: ingresos solo con permiso financiero', async () => {
    const withFinancial = await runWithTenant(tenantId, () => reports.dashboard(tenantId, true));
    expect(withFinancial.revenueToday).toBe(150);
    expect(withFinancial.activeClients).toBeGreaterThanOrEqual(0);

    const withoutFinancial = await runWithTenant(tenantId, () =>
      reports.dashboard(tenantId, false),
    );
    expect(withoutFinancial.revenueToday).toBeNull();
    expect(withoutFinancial.revenueMonth).toBeNull();
  });

  it('retention: cuenta vigentes al inicio que siguen vigentes al final', async () => {
    const client = await newClient();
    await owner.membership.create({
      data: {
        tenantId,
        clientId: client.id,
        planId,
        startDate: day(-20),
        endDate: day(20),
        status: 'ACTIVE',
        priceAgreed: 100,
        frozenDaysUsed: 0,
      },
    });
    const report = await runWithTenant(tenantId, () =>
      reports.retention(tenantId, { from: toYmd(day(-10)), to: toYmd(day(10)) }),
    );
    expect(report.startCount).toBeGreaterThanOrEqual(1);
    expect(report.retained).toBe(report.startCount);
    expect(report.rate).toBe(1);
  });

  it('RLS: otro tenant no ve ingresos', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'rep-x' });
    createdTenants.push(other.tenantId);
    const report = await runWithTenant(other.tenantId, () =>
      reports.revenue(other.tenantId, { groupBy: 'DAY' }),
    );
    expect(report.total).toBe(0);
  });

  it('normalización: marca EXPIRED pasada la gracia y respeta las vigentes', async () => {
    const expired = await newClient();
    const expiredMembership = await owner.membership.create({
      data: {
        tenantId,
        clientId: expired.id,
        planId,
        startDate: day(-35),
        endDate: day(-5), // vencida hace 5 días (> gracia de 1)
        status: 'ACTIVE',
        priceAgreed: 100,
        frozenDaysUsed: 0,
      },
    });
    const valid = await newClient();
    const validMembership = await owner.membership.create({
      data: {
        tenantId,
        clientId: valid.id,
        planId,
        startDate: day(-10),
        endDate: day(10),
        status: 'ACTIVE',
        priceAgreed: 100,
        frozenDaysUsed: 0,
      },
    });

    const result = await memberships.runDailyNormalization(tenantId);
    expect(result.expired).toBeGreaterThanOrEqual(1);

    const expiredRow = await owner.membership.findUnique({ where: { id: expiredMembership.id } });
    const validRow = await owner.membership.findUnique({ where: { id: validMembership.id } });
    expect(expiredRow?.status).toBe('EXPIRED');
    expect(validRow?.status).toBe('ACTIVE');
  });

  it('normalización: auto-reanuda una pausa vencida y reconcilia el freeze', async () => {
    const client = await newClient();
    const membership = await owner.membership.create({
      data: {
        tenantId,
        clientId: client.id,
        planId,
        startDate: day(-10),
        endDate: day(20),
        status: 'FROZEN',
        frozenUntil: day(-1), // la pausa ya terminó
        priceAgreed: 100,
        frozenDaysUsed: 5,
      },
    });
    const freeze = await owner.membershipFreeze.create({
      data: {
        tenantId,
        membershipId: membership.id,
        days: 5,
        startDate: day(-6),
        previousEndDate: day(15),
        newEndDate: day(20),
      },
    });

    await memberships.runDailyNormalization(tenantId);

    const row = await owner.membership.findUnique({ where: { id: membership.id } });
    const freezeRow = await owner.membershipFreeze.findUnique({ where: { id: freeze.id } });
    expect(row?.status).toBe('ACTIVE');
    expect(row?.frozenUntil).toBeNull();
    expect(freezeRow?.resumedAt).not.toBeNull();
  });

  it('clients: cuenta nuevos clientes, nuevas membresías y padrón activo', async () => {
    const report = await runWithTenant(tenantId, () => reports.clients(tenantId, {}));
    expect(report.newClients).toBeGreaterThanOrEqual(1);
    expect(report.activeClients).toBeGreaterThanOrEqual(1);
  });

  it('attendance: responde totales y distribución sin asistencias', async () => {
    const report = await runWithTenant(tenantId, () => reports.attendance(tenantId, {}));
    expect(report.total).toBeGreaterThanOrEqual(0);
    expect(report.byWeekday).toHaveLength(7);
    expect(report.byHour).toHaveLength(24);
  });

  it('delinquency: devuelve conteos y la lista de morosos (snapshot actual)', async () => {
    const report = await runWithTenant(tenantId, () => reports.delinquency(tenantId));
    expect(report.overdueCount).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(report.overdue)).toBe(true);
  });

  it('cash: incluye un turno cerrado dentro del rango con sus totales', async () => {
    const session = await owner.cashRegisterSession.create({
      data: {
        tenantId,
        status: 'CLOSED',
        openingAmount: 50,
        openedAt: new Date(),
        closedAt: new Date(),
        countedCashAmount: 150,
        expectedCashAmount: 150,
        difference: 0,
      },
    });
    const client = await newClient();
    await owner.payment.create({
      data: {
        tenantId,
        cashSessionId: session.id,
        clientId: client.id,
        amount: 100,
        method: 'CASH',
        status: 'COMPLETED',
        receiptNumber: ++receiptSeq,
      },
    });
    const report = await runWithTenant(tenantId, () => reports.cash(tenantId, {}));
    const row = report.sessions.find((s) => s.sessionId === session.id);
    expect(row).toBeDefined();
    expect(row?.income).toBe(100);
    expect(report.totalIncome).toBeGreaterThanOrEqual(100);
  });

  it('export: genera XLSX/CSV/PDF en base64 con filename y mime coherentes', async () => {
    for (const format of ['XLSX', 'CSV', 'PDF'] as const) {
      const file = await runWithTenant(tenantId, () =>
        reports.export(tenantId, { type: 'REVENUE', format, groupBy: 'DAY' }, true),
      );
      expect(Buffer.from(file.base64, 'base64').length).toBeGreaterThan(0);
      expect(file.filename).toContain('revenue');
      expect(file.mimeType.length).toBeGreaterThan(0);
    }
  });

  it('comparative: período actual vs anterior equivalente (métricas y variación)', async () => {
    // Rango actual: hoy (incluye los pagos de "hoy" sembrados en este spec).
    const report = await runWithTenant(tenantId, () =>
      reports.comparative(tenantId, { from: toYmd(today), to: toYmd(today) }),
    );

    // El período anterior equivalente termina justo antes del inicio del actual.
    expect(report.previousTo.getTime()).toBeLessThan(report.from.getTime());
    expect(report.metrics.map((m) => m.key)).toEqual([
      'revenue',
      'newClients',
      'newMemberships',
      'attendances',
    ]);

    const revenue = report.metrics.find((m) => m.key === 'revenue');
    expect(revenue?.current).toBeGreaterThanOrEqual(150); // pagos de hoy del spec
    // delta = actual − anterior; coherente con los valores devueltos.
    expect(revenue?.delta).toBe(Math.round((revenue!.current - revenue!.previous) * 100) / 100);
  });

  it('comparative: exportable a XLSX/CSV/PDF en base64', async () => {
    const file = await runWithTenant(tenantId, () =>
      reports.export(tenantId, { type: 'COMPARATIVE', format: 'XLSX' }, true),
    );
    expect(Buffer.from(file.base64, 'base64').length).toBeGreaterThan(0);
    expect(file.filename).toContain('comparative');
  });

  it('inventory: top products excluye anuladas, ordena por cantidad y cuenta stock bajo', async () => {
    // El reporte de inventario exige el módulo activo.
    await owner.tenantSettings.upsert({
      where: { tenantId },
      create: { tenantId, inventoryEnabled: true },
      update: { inventoryEnabled: true },
    });
    // A: stock bajo (1 ≤ umbral 5). B: stock holgado.
    const a = await owner.product.create({
      data: {
        tenantId,
        name: `Rep-A-${randomUUID().slice(0, 6)}`,
        price: 10,
        stock: 1,
        lowStockThreshold: 5,
      },
    });
    const b = await owner.product.create({
      data: {
        tenantId,
        name: `Rep-B-${randomUUID().slice(0, 6)}`,
        price: 20,
        stock: 50,
        lowStockThreshold: 5,
      },
    });

    const makeSale = async (product: typeof a, qty: number, status: 'COMPLETED' | 'VOIDED') => {
      const payment = await owner.payment.create({
        data: {
          tenantId,
          cashSessionId,
          amount: Number(product.price) * qty,
          method: 'CASH',
          status,
          kind: 'PRODUCT',
          receiptNumber: ++receiptSeq,
          createdAt: new Date(),
        },
      });
      await owner.productSale.create({
        data: {
          tenantId,
          paymentId: payment.id,
          items: {
            create: [
              {
                tenantId,
                productId: product.id,
                productName: product.name,
                quantity: qty,
                unitPrice: product.price,
                lineTotal: Number(product.price) * qty,
              },
            ],
          },
        },
      });
    };
    await makeSale(a, 5, 'COMPLETED');
    await makeSale(a, 3, 'VOIDED'); // anulada: NO debe contar
    await makeSale(b, 2, 'COMPLETED');

    const report = await runWithTenant(tenantId, () =>
      reports.inventory(tenantId, { from: toYmd(today), to: toYmd(today) }, true),
    );
    const top = report.topProducts;
    const aRow = top.find((p) => p.productId === a.id);
    const bRow = top.find((p) => p.productId === b.id);
    expect(aRow?.quantitySold).toBe(5); // la venta anulada (3) queda excluida
    expect(bRow?.quantitySold).toBe(2);
    expect(aRow?.revenue).toBe(50); // columna financiera incluida
    // Ordenado por más vendido: A (5) antes que B (2).
    expect(top.findIndex((p) => p.productId === a.id)).toBeLessThan(
      top.findIndex((p) => p.productId === b.id),
    );
    // Conteo de stock bajo: A sí, B no.
    expect(report.stock.find((s) => s.productId === a.id)?.lowStock).toBe(true);
    expect(report.stock.find((s) => s.productId === b.id)?.lowStock).toBe(false);
    expect(report.lowStockCount).toBeGreaterThanOrEqual(1);
  });

  it('inventory: con el módulo desactivado falla PRECONDITION_FAILED', async () => {
    await owner.tenantSettings.update({ where: { tenantId }, data: { inventoryEnabled: false } });
    await expect(
      runWithTenant(tenantId, () => reports.inventory(tenantId, {}, true)),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await owner.tenantSettings.update({ where: { tenantId }, data: { inventoryEnabled: true } });
  });
});
