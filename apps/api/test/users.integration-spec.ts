import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { RateLimitModule } from '../src/trpc/rate-limit.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { UsersService } from '../src/users/users.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración del módulo Users: reglas anti-escalación de privilegios. Solo un
 * OWNER puede crear/promover/gestionar cuentas OWNER, y nadie cambia su propio rol.
 */
describe('Users — anti-escalación de rol (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let users: UsersService;
  let tenantId = '';
  let ownerUserId = '';
  let adminUserId = '';

  const PASSWORD = 'Password123!';
  const newUser = (over: Partial<{ email: string; role: 'OWNER' | 'ADMIN' | 'RECEPTIONIST' }>) => ({
    email: over.email ?? `u-${Math.random().toString(36).slice(2, 8)}@demo.com`,
    firstName: 'New',
    lastName: 'User',
    role: over.role ?? ('RECEPTIONIST' as const),
    password: PASSWORD,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, RateLimitModule, UsersModule],
    }).compile();
    await moduleRef.init();
    users = moduleRef.get(UsersService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'usr', role: 'OWNER' });
    tenantId = t.tenantId;
    ownerUserId = t.userId;
    createdTenants.push(t.tenantId);
    const admin = await owner.user.create({
      data: {
        tenantId,
        email: `admin-${Math.random().toString(36).slice(2, 8)}@demo.com`,
        passwordHash: 'x',
        firstName: 'Ada',
        lastName: 'Admin',
        role: 'ADMIN',
      },
    });
    adminUserId = admin.id;
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('un ADMIN no puede crear un usuario OWNER', async () => {
    await expect(
      runWithTenant(tenantId, () =>
        users.create(tenantId, adminUserId, 'ADMIN', newUser({ role: 'OWNER' })),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('un ADMIN sí puede crear un RECEPTIONIST', async () => {
    const created = await runWithTenant(tenantId, () =>
      users.create(tenantId, adminUserId, 'ADMIN', newUser({ role: 'RECEPTIONIST' })),
    );
    expect(created.role).toBe('RECEPTIONIST');
  });

  it('un OWNER sí puede crear otro OWNER', async () => {
    const created = await runWithTenant(tenantId, () =>
      users.create(tenantId, ownerUserId, 'OWNER', newUser({ role: 'OWNER' })),
    );
    expect(created.role).toBe('OWNER');
  });

  it('un ADMIN no puede promover a otro usuario a OWNER', async () => {
    const recep = await runWithTenant(tenantId, () =>
      users.create(tenantId, ownerUserId, 'OWNER', newUser({ role: 'RECEPTIONIST' })),
    );
    await expect(
      runWithTenant(tenantId, () =>
        users.update(tenantId, adminUserId, 'ADMIN', {
          id: recep.id,
          firstName: 'New',
          lastName: 'User',
          role: 'OWNER',
        }),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('un ADMIN no puede gestionar a un OWNER (editar su cuenta)', async () => {
    await expect(
      runWithTenant(tenantId, () =>
        users.update(tenantId, adminUserId, 'ADMIN', {
          id: ownerUserId,
          firstName: 'Hacked',
          lastName: 'Owner',
          role: 'OWNER',
        }),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('nadie puede cambiar su propio rol', async () => {
    await expect(
      runWithTenant(tenantId, () =>
        users.update(tenantId, adminUserId, 'ADMIN', {
          id: adminUserId,
          firstName: 'Ada',
          lastName: 'Admin',
          role: 'RECEPTIONIST',
        }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  async function seedSession(userId: string): Promise<string> {
    const token = await owner.refreshToken.create({
      data: {
        tenantId,
        userId,
        tokenHash: 'live-hash',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    return token.id;
  }

  it('resetear la contraseña revoca las sesiones vivas del usuario', async () => {
    const target = await runWithTenant(tenantId, () =>
      users.create(tenantId, ownerUserId, 'OWNER', newUser({ role: 'RECEPTIONIST' })),
    );
    const sid = await seedSession(target.id);
    await runWithTenant(tenantId, () =>
      users.resetPassword(tenantId, ownerUserId, 'OWNER', { id: target.id, password: PASSWORD }),
    );
    const token = await owner.refreshToken.findUnique({ where: { id: sid } });
    expect(token?.revokedAt).not.toBeNull();
  });

  it('desactivar un usuario revoca sus sesiones vivas', async () => {
    const target = await runWithTenant(tenantId, () =>
      users.create(tenantId, ownerUserId, 'OWNER', newUser({ role: 'RECEPTIONIST' })),
    );
    const sid = await seedSession(target.id);
    await runWithTenant(tenantId, () =>
      users.setActive(tenantId, ownerUserId, 'OWNER', target.id, false),
    );
    const token = await owner.refreshToken.findUnique({ where: { id: sid } });
    expect(token?.revokedAt).not.toBeNull();
  });
});
