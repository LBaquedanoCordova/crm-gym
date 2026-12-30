import { randomUUID } from 'node:crypto';
import type { AppConfigService } from '../src/config/app-config.service.js';
import { UserRole } from '../src/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Verifica el aislamiento multi-tenant por RLS y la atomicidad del Unit of Work,
 * contra una Postgres real. Requiere: migraciones aplicadas, rol `app_user`
 * (DATABASE_URL) sujeto a RLS, y rol owner (DATABASE_MIGRATION_URL) con BYPASSRLS.
 */

// Config mínima para el PrismaService: debe conectarse con DATABASE_URL (app_user,
// sujeto a RLS) para que el test ejerza las políticas, no la conexión owner.
const testConfig = {
  get: (key: string) => process.env[key],
} as unknown as AppConfigService;

describe('RLS · aislamiento multi-tenant + Unit of Work (integración)', () => {
  const owner = createOwnerClient();
  const prisma = new PrismaService(testConfig);

  let tenantAId: string;
  let userAId: string;
  let tenantBId: string;
  let userBId: string;

  beforeAll(async () => {
    const a = await createTenantWithUser(owner, { slugPrefix: 'a' });
    const b = await createTenantWithUser(owner, { slugPrefix: 'b' });
    tenantAId = a.tenantId;
    userAId = a.userId;
    tenantBId = b.tenantId;
    userBId = b.userId;
    await prisma.onModuleInit();
  });

  afterAll(async () => {
    await cleanupTenants(owner, [tenantAId, tenantBId]);
    await owner.$disconnect();
    await prisma.onModuleDestroy();
  });

  it('bajo el tenant A solo se ven usuarios de A', async () => {
    const users = await runWithTenant(tenantAId, () => prisma.db.user.findMany());
    expect(users).toHaveLength(1);
    expect(users[0].tenantId).toBe(tenantAId);
  });

  it('el tenant A no puede leer un usuario del tenant B', async () => {
    const found = await runWithTenant(tenantAId, () =>
      prisma.db.user.findUnique({ where: { id: userBId } }),
    );
    expect(found).toBeNull();
  });

  it('sin contexto de tenant, las tablas con RLS no devuelven filas', async () => {
    const users = await prisma.db.user.findMany();
    expect(users).toHaveLength(0);
  });

  it('WITH CHECK impide crear un usuario en otro tenant', async () => {
    await expect(
      runWithTenant(tenantAId, () =>
        prisma.db.user.create({
          data: {
            tenantId: tenantBId,
            email: `x-${randomUUID()}@demo.com`,
            passwordHash: 'x',
            firstName: 'X',
            lastName: 'X',
            role: UserRole.OWNER,
          },
        }),
      ),
    ).rejects.toBeDefined();
  });

  it('withTenant commitea juntas todas las escrituras de la transacción', async () => {
    await prisma.withTenant(tenantAId, async (tx) => {
      await tx.auditLog.create({
        data: { tenantId: tenantAId, userId: userAId, action: 'test.commit', entity: 'user' },
      });
    });
    const logs = await runWithTenant(tenantAId, () =>
      prisma.db.auditLog.findMany({ where: { action: 'test.commit' } }),
    );
    expect(logs).toHaveLength(1);
  });

  it('withTenant revierte TODAS las escrituras si el callback lanza (atomicidad)', async () => {
    await expect(
      prisma.withTenant(tenantAId, async (tx) => {
        await tx.auditLog.create({
          data: { tenantId: tenantAId, userId: userAId, action: 'test.rollback', entity: 'user' },
        });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    const logs = await runWithTenant(tenantAId, () =>
      prisma.db.auditLog.findMany({ where: { action: 'test.rollback' } }),
    );
    expect(logs).toHaveLength(0);
  });

  // Fase 4 añadió tablas hijas (products, product_sales, product_sale_items,
  // invoices) y tenant_settings. RLS debe aislarlas igual que las de fases
  // previas. Se siembra la cadena completa del tenant B con el cliente owner
  // (BYPASSRLS) y se verifica que el tenant A, sujeto a RLS, no las vea.
  describe('tablas de Fase 4 (inventario + facturación + settings)', () => {
    let productBId: string;
    let saleItemBId: string;
    let invoiceBId: string;

    beforeAll(async () => {
      await owner.tenantSettings.upsert({
        where: { tenantId: tenantBId },
        create: { tenantId: tenantBId, receiptNextNumber: 7, billingNextNumber: 3 },
        update: { receiptNextNumber: 7 },
      });
      const product = await owner.product.create({
        data: { tenantId: tenantBId, name: 'B-only product', price: 10, stock: 5 },
      });
      productBId = product.id;
      const cash = await owner.cashRegisterSession.create({
        data: { tenantId: tenantBId, openingAmount: 0, openedById: userBId },
      });
      const payment = await owner.payment.create({
        data: {
          tenantId: tenantBId,
          cashSessionId: cash.id,
          amount: 10,
          method: 'CASH',
          kind: 'PRODUCT',
          receiptNumber: 7,
        },
      });
      const sale = await owner.productSale.create({
        data: { tenantId: tenantBId, paymentId: payment.id },
      });
      const item = await owner.productSaleItem.create({
        data: {
          tenantId: tenantBId,
          saleId: sale.id,
          productId: product.id,
          productName: 'B-only product',
          quantity: 1,
          unitPrice: 10,
          lineTotal: 10,
        },
      });
      saleItemBId = item.id;
      const invoice = await owner.invoice.create({
        data: { tenantId: tenantBId, paymentId: payment.id, total: 10 },
      });
      invoiceBId = invoice.id;
    });

    it('el tenant A no ve productos del tenant B', async () => {
      const all = await runWithTenant(tenantAId, () => prisma.db.product.findMany());
      expect(all).toHaveLength(0);
      const byId = await runWithTenant(tenantAId, () =>
        prisma.db.product.findUnique({ where: { id: productBId } }),
      );
      expect(byId).toBeNull();
    });

    it('el tenant A no ve líneas de venta del tenant B', async () => {
      const all = await runWithTenant(tenantAId, () => prisma.db.productSaleItem.findMany());
      expect(all).toHaveLength(0);
      const byId = await runWithTenant(tenantAId, () =>
        prisma.db.productSaleItem.findUnique({ where: { id: saleItemBId } }),
      );
      expect(byId).toBeNull();
    });

    it('el tenant A no ve boletas del tenant B', async () => {
      const all = await runWithTenant(tenantAId, () => prisma.db.invoice.findMany());
      expect(all).toHaveLength(0);
      const byId = await runWithTenant(tenantAId, () =>
        prisma.db.invoice.findUnique({ where: { id: invoiceBId } }),
      );
      expect(byId).toBeNull();
    });

    it('el tenant A no ve el tenant_settings del tenant B', async () => {
      const found = await runWithTenant(tenantAId, () =>
        prisma.db.tenantSettings.findUnique({ where: { tenantId: tenantBId } }),
      );
      expect(found).toBeNull();
    });

    it('sin contexto de tenant, las tablas de Fase 4 no devuelven filas', async () => {
      expect(await prisma.db.product.findMany()).toHaveLength(0);
      expect(await prisma.db.productSaleItem.findMany()).toHaveLength(0);
      expect(await prisma.db.invoice.findMany()).toHaveLength(0);
      expect(await prisma.db.tenantSettings.findMany()).toHaveLength(0);
    });

    it('WITH CHECK impide crear un producto en otro tenant', async () => {
      await expect(
        runWithTenant(tenantAId, () =>
          prisma.db.product.create({
            data: { tenantId: tenantBId, name: `x-${randomUUID()}`, price: 1, stock: 0 },
          }),
        ),
      ).rejects.toBeDefined();
    });
  });
});
