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
});
