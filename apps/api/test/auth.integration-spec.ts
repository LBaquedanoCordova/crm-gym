import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { RateLimitModule } from '../src/trpc/rate-limit.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { UserRole, type PrismaClient } from '../src/prisma/client.js';
import { createOwnerClient, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de la lógica de sesión (login / refresh con rotación / detección
 * de reutilización / logout) contra una Postgres real. Ejercita el camino de
 * seguridad más sensible, que no cubren los tests unitarios. Usa el cliente
 * owner (BYPASSRLS) para preparar e inspeccionar datos, y el AuthService real
 * (conectado como app_user, sujeto a RLS) para operar.
 */

const PASSWORD = 'Password123!';

interface LoginUser {
  tenantId: string;
  userId: string;
  tenantSlug: string;
  email: string;
}

async function createLoginUser(owner: PrismaClient): Promise<LoginUser> {
  const suffix = randomUUID().slice(0, 8);
  const tenant = await owner.tenant.create({
    data: { name: 'Auth', slug: `auth-${suffix}` },
  });
  const email = `u-${suffix}@demo.com`;
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const user = await owner.user.create({
    data: {
      tenantId: tenant.id,
      email,
      passwordHash,
      firstName: 'Auth',
      lastName: 'User',
      role: UserRole.OWNER,
    },
  });
  return { tenantId: tenant.id, userId: user.id, tenantSlug: tenant.slug, email };
}

describe('Auth · login/refresh/rotación/reuse/logout (integración)', () => {
  const owner = createOwnerClient();
  let auth: AuthService;
  const createdTenants: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, RateLimitModule, AuthModule],
    }).compile();
    await moduleRef.init();
    auth = moduleRef.get(AuthService);
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  async function newUser(): Promise<LoginUser> {
    const u = await createLoginUser(owner);
    createdTenants.push(u.tenantId);
    return u;
  }

  it('login válido devuelve tokens, crea el refresh token y audita', async () => {
    const u = await newUser();
    const result = await auth.login({
      tenantSlug: u.tenantSlug,
      email: u.email,
      password: PASSWORD,
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(result.user.id).toBe(u.userId);

    const tokens = await owner.refreshToken.findMany({ where: { userId: u.userId } });
    expect(tokens).toHaveLength(1);
    expect(tokens[0].revokedAt).toBeNull();

    const audits = await owner.auditLog.findMany({
      where: { tenantId: u.tenantId, action: 'auth.login' },
    });
    expect(audits).toHaveLength(1);
  });

  it('login con contraseña inválida es rechazado', async () => {
    const u = await newUser();
    await expect(
      auth.login({ tenantSlug: u.tenantSlug, email: u.email, password: 'wrong' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('refresh rota el token: revoca el anterior, crea uno nuevo y audita', async () => {
    const u = await newUser();
    const first = await auth.login({
      tenantSlug: u.tenantSlug,
      email: u.email,
      password: PASSWORD,
    });

    const rotated = await auth.refresh(first.refreshToken);
    expect(rotated.refreshToken).not.toBe(first.refreshToken);

    const tokens = await owner.refreshToken.findMany({
      where: { userId: u.userId },
      orderBy: { createdAt: 'asc' },
    });
    expect(tokens).toHaveLength(2);
    expect(tokens[0].revokedAt).not.toBeNull(); // el usado quedó revocado
    expect(tokens[1].revokedAt).toBeNull(); // el nuevo está activo

    const audits = await owner.auditLog.findMany({
      where: { tenantId: u.tenantId, action: 'auth.refresh' },
    });
    expect(audits).toHaveLength(1);
  });

  it('reutilizar un refresh ya rotado revoca TODA la familia y audita el evento', async () => {
    const u = await newUser();
    const first = await auth.login({
      tenantSlug: u.tenantSlug,
      email: u.email,
      password: PASSWORD,
    });
    const rotated = await auth.refresh(first.refreshToken); // rota: first queda revocado

    // Replay del token ya rotado → reutilización.
    await expect(auth.refresh(first.refreshToken)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    // Toda la familia (incluido el token que estaba activo tras la rotación) queda revocada.
    const active = await owner.refreshToken.findMany({
      where: { userId: u.userId, revokedAt: null },
    });
    expect(active).toHaveLength(0);

    // El nuevo token ya no sirve: su sesión fue invalidada.
    await expect(auth.refresh(rotated.refreshToken)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });

    const reuseAudits = await owner.auditLog.findMany({
      where: { tenantId: u.tenantId, action: 'auth.refresh_reuse_detected' },
    });
    expect(reuseAudits.length).toBeGreaterThanOrEqual(1);
  });

  it('logout revoca la sesión y audita; un segundo logout es idempotente', async () => {
    const u = await newUser();
    const session = await auth.login({
      tenantSlug: u.tenantSlug,
      email: u.email,
      password: PASSWORD,
    });

    await auth.logout(session.refreshToken);

    const active = await owner.refreshToken.findMany({
      where: { userId: u.userId, revokedAt: null },
    });
    expect(active).toHaveLength(0);

    const audits = await owner.auditLog.findMany({
      where: { tenantId: u.tenantId, action: 'auth.logout' },
    });
    expect(audits).toHaveLength(1);

    // Segundo logout: no lanza y no duplica auditoría.
    await expect(auth.logout(session.refreshToken)).resolves.toBeUndefined();
    const auditsAfter = await owner.auditLog.findMany({
      where: { tenantId: u.tenantId, action: 'auth.logout' },
    });
    expect(auditsAfter).toHaveLength(1);
  });
});
