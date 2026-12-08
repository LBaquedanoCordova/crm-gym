import { randomUUID } from 'node:crypto';
import { PrismaClient, UserRole } from '@prisma/client';

export interface SeededTenant {
  tenantId: string;
  userId: string;
  email: string;
}

/**
 * Crea un tenant con un usuario, usando el cliente `owner` (BYPASSRLS) para
 * preparar datos de prueba sin restricción de RLS. Reutilizable por las fases
 * siguientes en sus tests de integración multi-tenant.
 */
export async function createTenantWithUser(
  owner: PrismaClient,
  opts: { slugPrefix?: string; role?: UserRole } = {},
): Promise<SeededTenant> {
  const suffix = randomUUID().slice(0, 8);
  const prefix = opts.slugPrefix ?? 't';
  const tenant = await owner.tenant.create({
    data: { name: prefix.toUpperCase(), slug: `${prefix}-${suffix}` },
  });
  const email = `user-${suffix}@demo.com`;
  const user = await owner.user.create({
    data: {
      tenantId: tenant.id,
      email,
      passwordHash: 'x',
      firstName: 'Test',
      lastName: 'User',
      role: opts.role ?? UserRole.OWNER,
    },
  });
  return { tenantId: tenant.id, userId: user.id, email };
}

/** Elimina tenants de prueba (y sus filas dependientes vía ON DELETE CASCADE). */
export async function cleanupTenants(owner: PrismaClient, ids: string[]): Promise<void> {
  await owner.tenant.deleteMany({ where: { id: { in: ids } } });
}
