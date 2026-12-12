import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { ClientsModule } from '../src/clients/clients.module.js';
import { ClientsService } from '../src/clients/clients.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración del módulo Clients contra Postgres real: CRUD, búsqueda, conflicto
 * de documento y aislamiento RLS entre tenants. Los servicios leen vía `prisma.db`
 * (sujeto a RLS), por eso las llamadas se envuelven en `runWithTenant` para fijar
 * el contexto de tenant (lo que en producción hace el middleware tRPC).
 */
describe('Clients (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let clients: ClientsService;
  let prisma: PrismaService;
  let tenantA = '';
  let userA = '';
  let tenantB = '';

  const baseClient = {
    firstName: 'Juan',
    lastName: 'Pérez',
    documentType: 'DNI' as const,
    documentNumber: '12345678',
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, ClientsModule],
    }).compile();
    await moduleRef.init();
    clients = moduleRef.get(ClientsService);
    prisma = moduleRef.get(PrismaService);

    const a = await createTenantWithUser(owner, { slugPrefix: 'cli-a' });
    const b = await createTenantWithUser(owner, { slugPrefix: 'cli-b' });
    tenantA = a.tenantId;
    userA = a.userId;
    tenantB = b.tenantId;
    createdTenants.push(a.tenantId, b.tenantId);
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('crea un cliente y lo encuentra por búsqueda (con código de acceso para QR)', async () => {
    const created = await runWithTenant(tenantA, () => clients.create(tenantA, userA, baseClient));
    expect(created.accessCode).toBeTruthy();

    const result = await runWithTenant(tenantA, () =>
      clients.search(tenantA, { query: 'Pérez', page: 1, pageSize: 20, includeInactive: false }),
    );
    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(created.id);
  });

  it('rechaza un documento duplicado dentro del mismo tenant (CONFLICT)', async () => {
    await expect(
      runWithTenant(tenantA, () =>
        clients.create(tenantA, userA, { ...baseClient, firstName: 'Otro' }),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('RLS: el tenant B no puede ver los clientes del tenant A', async () => {
    const visibleInB = await runWithTenant(tenantB, () => prisma.db.client.findMany());
    expect(visibleInB).toHaveLength(0);
  });

  it('actualiza un cliente existente', async () => {
    const { items } = await runWithTenant(tenantA, () =>
      clients.search(tenantA, { page: 1, pageSize: 20, includeInactive: false }),
    );
    const id = items[0]!.id;
    const updated = await runWithTenant(tenantA, () =>
      clients.update(tenantA, userA, { id, ...baseClient, lastName: 'Gómez' }),
    );
    expect(updated.lastName).toBe('Gómez');
  });

  it('soft-delete: desactiva (fila persiste, oculta por defecto, visible con includeInactive) y audita', async () => {
    const created = await runWithTenant(tenantA, () =>
      clients.create(tenantA, userA, {
        ...baseClient,
        documentNumber: '87654321',
        lastName: 'Inactivo',
      }),
    );
    await runWithTenant(tenantA, () => clients.remove(tenantA, userA, created.id));

    // La fila sigue existiendo en la BD (no se borró), solo isActive=false.
    const stillInDb = await owner.client.findUnique({ where: { id: created.id } });
    expect(stillInDb?.isActive).toBe(false);

    // Oculta en el listado por defecto…
    const hidden = await runWithTenant(tenantA, () =>
      clients.search(tenantA, { query: 'Inactivo', page: 1, pageSize: 20, includeInactive: false }),
    );
    expect(hidden.items.find((c) => c.id === created.id)).toBeUndefined();

    // …pero visible al pedir inactivos.
    const shown = await runWithTenant(tenantA, () =>
      clients.search(tenantA, { query: 'Inactivo', page: 1, pageSize: 20, includeInactive: true }),
    );
    expect(shown.items.find((c) => c.id === created.id)).toBeTruthy();

    const audits = await owner.auditLog.findMany({
      where: { tenantId: tenantA, action: 'client.deactivate', entityId: created.id },
    });
    expect(audits).toHaveLength(1);

    // Reactivación: vuelve a estar activa y a aparecer en el listado por defecto.
    await runWithTenant(tenantA, () => clients.reactivate(tenantA, userA, created.id));
    const reactivated = await owner.client.findUnique({ where: { id: created.id } });
    expect(reactivated?.isActive).toBe(true);
  });
});
