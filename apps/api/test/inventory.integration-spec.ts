import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { ClientsModule } from '../src/clients/clients.module.js';
import { ClientsService } from '../src/clients/clients.service.js';
import { PaymentsModule } from '../src/payments/payments.module.js';
import { CashService } from '../src/payments/cash.service.js';
import { PlatformModule } from '../src/platform/platform.module.js';
import { ModulesService } from '../src/platform/modules.service.js';
import { InventoryModule } from '../src/inventory/inventory.module.js';
import { ProductsService } from '../src/inventory/products.service.js';
import { SalesService } from '../src/inventory/sales.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de Inventario (Fase 4) contra Postgres real: CRUD con aislamiento RLS,
 * gating de módulo, venta atómica (stock↓, Payment kind=PRODUCT, recibo correlativo,
 * caja), stock insuficiente, anulación que restaura stock y desactivación (soft-delete).
 */
describe('Inventory (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let products: ProductsService;
  let sales: SalesService;
  let modules: ModulesService;
  let cash: CashService;
  let clients: ClientsService;
  let prisma: PrismaService;
  let tenantId = '';
  let userId = '';
  let docSeq = 30_000_000;

  async function newClientWithDoc(): Promise<string> {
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

  async function createProduct(
    name: string,
    opts: { price?: number; stock?: number; threshold?: number } = {},
  ): Promise<string> {
    const product = await runWithTenant(tenantId, () =>
      products.create(tenantId, userId, {
        name,
        price: opts.price ?? 10,
        stock: opts.stock ?? 20,
        lowStockThreshold: opts.threshold ?? 0,
        isActive: true,
      }),
    );
    return product.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppConfigModule,
        PrismaModule,
        AuditModule,
        ClientsModule,
        PlatformModule,
        PaymentsModule,
        InventoryModule,
      ],
    }).compile();
    await moduleRef.init();
    products = moduleRef.get(ProductsService);
    sales = moduleRef.get(SalesService);
    modules = moduleRef.get(ModulesService);
    cash = moduleRef.get(CashService);
    clients = moduleRef.get(ClientsService);
    prisma = moduleRef.get(PrismaService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'inv' });
    tenantId = t.tenantId;
    userId = t.userId;
    createdTenants.push(t.tenantId);
    // Activa el módulo Inventory para el negocio (Billing queda apagado).
    await runWithTenant(tenantId, () =>
      modules.update(tenantId, userId, { inventoryEnabled: true, billingEnabled: false }),
    );
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('con el módulo desactivado, crear producto falla PRECONDITION_FAILED', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'inv-off' });
    createdTenants.push(other.tenantId);
    await expect(
      runWithTenant(other.tenantId, () =>
        products.create(other.tenantId, other.userId, {
          name: 'Agua',
          price: 3,
          stock: 10,
          lowStockThreshold: 0,
          isActive: true,
        }),
      ),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });

  it('crea, lista, ajusta stock (SET/ADD) y desactiva un producto', async () => {
    const id = await createProduct('Proteína', { price: 80, stock: 5, threshold: 2 });

    const listed = await runWithTenant(tenantId, () => products.list(tenantId));
    expect(listed.some((p) => p.id === id)).toBe(true);

    const afterSet = await runWithTenant(tenantId, () =>
      products.adjustStock(tenantId, userId, { id, mode: 'SET', quantity: 12 }),
    );
    expect(afterSet.stock).toBe(12);

    const afterAdd = await runWithTenant(tenantId, () =>
      products.adjustStock(tenantId, userId, { id, mode: 'ADD', quantity: -3 }),
    );
    expect(afterAdd.stock).toBe(9);

    await runWithTenant(tenantId, () => products.remove(tenantId, userId, id));
    const afterRemove = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id } }),
    );
    expect(afterRemove.isActive).toBe(false);
  });

  it('ajustar stock con SET negativo falla (no deja stock negativo)', async () => {
    const id = await createProduct('Barra', { stock: 2 });
    await expect(
      runWithTenant(tenantId, () =>
        products.adjustStock(tenantId, userId, { id, mode: 'ADD', quantity: -5 }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('vender exige una caja abierta', async () => {
    const productId = await createProduct('Gatorade', { price: 6, stock: 10 });
    await expect(
      runWithTenant(tenantId, () =>
        sales.sell(tenantId, userId, {
          items: [{ productId, quantity: 1 }],
          method: 'CASH',
          idempotencyKey: randomUUID(),
        }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('vende atómicamente: descuenta stock, crea Payment kind=PRODUCT y cuenta en caja', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Toalla', { price: 15, stock: 10 });
    const clientId = await newClientWithDoc();

    const receipt = await runWithTenant(tenantId, () =>
      sales.sell(tenantId, userId, {
        clientId,
        items: [{ productId, quantity: 3 }],
        method: 'CASH',
        idempotencyKey: randomUUID(),
      }),
    );
    expect(receipt.total).toBe(45);
    expect(receipt.receiptNumber).toBeGreaterThan(0);
    // Billing apagado → no se encoló boleta (solo recibo interno).
    expect(receipt.invoiceQueued).toBe(false);

    const product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(7);

    const payment = await runWithTenant(tenantId, () =>
      prisma.db.payment.findUniqueOrThrow({ where: { id: receipt.paymentId } }),
    );
    expect(payment.kind).toBe('PRODUCT');
    expect(Number(payment.amount)).toBe(45);

    const summary = await runWithTenant(tenantId, () => cash.currentSummary(tenantId));
    expect(summary?.summary.expectedCash).toBe(45);

    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 45 }));
  });

  it('rechaza la venta si no hay stock suficiente (sin descontar)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Creatina', { price: 50, stock: 2 });
    await expect(
      runWithTenant(tenantId, () =>
        sales.sell(tenantId, userId, {
          items: [{ productId, quantity: 5 }],
          method: 'CASH',
          idempotencyKey: randomUUID(),
        }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(2);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
  });

  it('idempotencia: una venta reenviada con la misma clave no duplica ni descuenta dos veces', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Shaker', { price: 20, stock: 10 });
    const input = {
      items: [{ productId, quantity: 2 }],
      method: 'CASH' as const,
      idempotencyKey: randomUUID(),
    };
    const first = await runWithTenant(tenantId, () => sales.sell(tenantId, userId, input));
    const second = await runWithTenant(tenantId, () => sales.sell(tenantId, userId, input));
    expect(second.paymentId).toBe(first.paymentId);
    const product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(8);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 40 }));
  });

  it('anular una venta restaura el stock y deja de contar en caja', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Muñequera', { price: 25, stock: 10 });
    const receipt = await runWithTenant(tenantId, () =>
      sales.sell(tenantId, userId, {
        items: [{ productId, quantity: 4 }],
        method: 'CASH',
        idempotencyKey: randomUUID(),
      }),
    );
    let product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(6);

    await runWithTenant(tenantId, () =>
      sales.void(tenantId, userId, { paymentId: receipt.paymentId, reason: 'Error de cobro' }),
    );
    product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(10);

    const summary = await runWithTenant(tenantId, () => cash.currentSummary(tenantId));
    expect(summary?.summary.expectedCash).toBe(0);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
  });

  it('no vende un producto desactivado', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Descontinuado', { price: 10, stock: 5 });
    await runWithTenant(tenantId, () => products.remove(tenantId, userId, productId));
    await expect(
      runWithTenant(tenantId, () =>
        sales.sell(tenantId, userId, {
          items: [{ productId, quantity: 1 }],
          method: 'CASH',
          idempotencyKey: randomUUID(),
        }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
  });

  it('vender con Billing activo encola una boleta PENDING para el pago', async () => {
    // Activa Billing (con RUC) solo para este caso; se apaga al final.
    await owner.tenantSettings.update({
      where: { tenantId },
      data: { billingEnabled: true, billingRuc: '20123456789', billingSeries: 'B001' },
    });
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Pre-entreno', { price: 40, stock: 5 });
    const clientId = await newClientWithDoc();
    const receipt = await runWithTenant(tenantId, () =>
      sales.sell(tenantId, userId, {
        clientId,
        items: [{ productId, quantity: 1 }],
        method: 'CASH',
        idempotencyKey: randomUUID(),
      }),
    );
    expect(receipt.invoiceQueued).toBe(true);
    const invoice = await runWithTenant(tenantId, () =>
      prisma.db.invoice.findFirstOrThrow({ where: { tenantId, paymentId: receipt.paymentId } }),
    );
    expect(invoice.status).toBe('PENDING');
    expect(invoice.clientDocument).not.toBeNull();
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 40 }));
    await owner.tenantSettings.update({ where: { tenantId }, data: { billingEnabled: false } });
  });

  it('dos ventas concurrentes de la última unidad: solo una gana, el stock nunca queda negativo', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Última unidad', { price: 10, stock: 1 });
    const sell = () =>
      runWithTenant(tenantId, () =>
        sales.sell(tenantId, userId, {
          items: [{ productId, quantity: 1 }],
          method: 'CASH',
          idempotencyKey: randomUUID(),
        }),
      );
    const results = await Promise.allSettled([sell(), sell()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(0);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 10 }));
  });

  it('dos ventas concurrentes reservan recibos distintos sin colisión (contador atómico)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const a = await createProduct('Concurrente A', { price: 5, stock: 10 });
    const b = await createProduct('Concurrente B', { price: 7, stock: 10 });
    const sell = (productId: string) =>
      runWithTenant(tenantId, () =>
        sales.sell(tenantId, userId, {
          items: [{ productId, quantity: 1 }],
          method: 'CASH',
          idempotencyKey: randomUUID(),
        }),
      );
    const [r1, r2] = await Promise.all([sell(a), sell(b)]);
    expect(r1.receiptNumber).not.toBe(r2.receiptNumber);
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 12 }));
  });

  it('doble anulación concurrente de una venta restaura el stock una sola vez', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('Doble anulación', { price: 10, stock: 10 });
    const receipt = await runWithTenant(tenantId, () =>
      sales.sell(tenantId, userId, {
        items: [{ productId, quantity: 3 }],
        method: 'CASH',
        idempotencyKey: randomUUID(),
      }),
    );
    const voidOnce = () =>
      runWithTenant(tenantId, () =>
        sales.void(tenantId, userId, { paymentId: receipt.paymentId, reason: 'Error de cobro' }),
      );
    const results = await Promise.allSettled([voidOnce(), voidOnce()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(10); // 10 − 3 + 3: restaurado UNA sola vez
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
  });

  it('con el módulo desactivado, vender falla PRECONDITION_FAILED', async () => {
    const off = await createTenantWithUser(owner, { slugPrefix: 'inv-sell-off' });
    createdTenants.push(off.tenantId);
    await expect(
      runWithTenant(off.tenantId, () =>
        sales.sell(off.tenantId, off.userId, {
          items: [{ productId: randomUUID(), quantity: 1 }],
          method: 'CASH',
          idempotencyKey: randomUUID(),
        }),
      ),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });

  it('anular una venta sigue permitido aunque el módulo se desactive (corrección de datos)', async () => {
    await runWithTenant(tenantId, () => cash.open(tenantId, userId, { openingAmount: 0 }));
    const productId = await createProduct('A corregir', { price: 10, stock: 5 });
    const receipt = await runWithTenant(tenantId, () =>
      sales.sell(tenantId, userId, {
        items: [{ productId, quantity: 2 }],
        method: 'CASH',
        idempotencyKey: randomUUID(),
      }),
    );
    // Apaga Inventario: la lectura se gatea, pero la corrección (void) debe seguir.
    await runWithTenant(tenantId, () =>
      modules.update(tenantId, userId, { inventoryEnabled: false, billingEnabled: false }),
    );
    await runWithTenant(tenantId, () =>
      sales.void(tenantId, userId, { paymentId: receipt.paymentId, reason: 'Corrección' }),
    );
    const product = await runWithTenant(tenantId, () =>
      prisma.db.product.findUniqueOrThrow({ where: { id: productId } }),
    );
    expect(product.stock).toBe(5);
    // Reactiva para no afectar casos posteriores.
    await runWithTenant(tenantId, () =>
      modules.update(tenantId, userId, { inventoryEnabled: true, billingEnabled: false }),
    );
    await runWithTenant(tenantId, () => cash.close(tenantId, userId, { countedCashAmount: 0 }));
  });

  it('reactivar por nombre: crear un producto con el nombre de uno desactivado lo reactiva', async () => {
    const id = await createProduct('Reactivable', { price: 10, stock: 8 });
    await runWithTenant(tenantId, () => products.remove(tenantId, userId, id));
    const recreated = await runWithTenant(tenantId, () =>
      products.create(tenantId, userId, {
        name: 'Reactivable',
        price: 12,
        stock: 20,
        lowStockThreshold: 2,
        isActive: true,
      }),
    );
    // Misma fila (preserva historial), reactivada y con los datos nuevos.
    expect(recreated.id).toBe(id);
    expect(recreated.isActive).toBe(true);
    expect(recreated.stock).toBe(20);
    expect(Number(recreated.price)).toBe(12);
  });

  it('RLS: otro tenant no ve los productos del primero', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'inv-x' });
    createdTenants.push(other.tenantId);
    const visible = await runWithTenant(other.tenantId, () => prisma.db.product.findMany());
    expect(visible).toHaveLength(0);
  });
});
