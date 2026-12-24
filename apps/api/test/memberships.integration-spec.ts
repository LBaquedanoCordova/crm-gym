import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { ClientsModule } from '../src/clients/clients.module.js';
import { ClientsService } from '../src/clients/clients.service.js';
import { MembershipsModule } from '../src/memberships/memberships.module.js';
import { MembershipsService } from '../src/memberships/memberships.service.js';
import { PlansService } from '../src/memberships/plans.service.js';
import { computeRenewal, diffDays } from '../src/memberships/membership-rules.js';
import { limaToday } from '../src/common/utils/time.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración del módulo Memberships contra Postgres real: asignación con la
 * regla "una sola activa por cliente", congelamiento que extiende el vencimiento,
 * renovación, permiso de descuento y aislamiento RLS entre tenants.
 */
describe('Memberships (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let plans: PlansService;
  let memberships: MembershipsService;
  let clients: ClientsService;
  let prisma: PrismaService;
  let tenantId = '';
  let userId = '';
  let planId = '';

  async function newClient(documentNumber: string): Promise<string> {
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
      imports: [AppConfigModule, PrismaModule, AuditModule, ClientsModule, MembershipsModule],
    }).compile();
    await moduleRef.init();
    plans = moduleRef.get(PlansService);
    memberships = moduleRef.get(MembershipsService);
    clients = moduleRef.get(ClientsService);
    prisma = moduleRef.get(PrismaService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'mem' });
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

  it('asigna una membresía activa y rechaza una segunda para el mismo cliente', async () => {
    const clientId = await newClient('10000001');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    expect(membership.status).toBe('ACTIVE');

    await expect(
      runWithTenant(tenantId, () =>
        memberships.assign(tenantId, userId, { clientId, planId }, false),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('congelar pausa la membresía (FROZEN + ventana) y extiende el vencimiento', async () => {
    const clientId = await newClient('10000002');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    const frozen = await runWithTenant(tenantId, () =>
      memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 5 }),
    );
    expect(frozen.status).toBe('FROZEN');
    expect(frozen.frozenUntil).not.toBeNull();
    expect(diffDays(frozen.endDate, membership.endDate)).toBe(5);
    expect(frozen.frozenDaysUsed).toBe(5);
  });

  it('no permite congelar una membresía ya congelada', async () => {
    const clientId = await newClient('10000006');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    await runWithTenant(tenantId, () =>
      memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 2 }),
    );
    await expect(
      runWithTenant(tenantId, () =>
        memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('reanudar el mismo día reconcilia: devuelve los días no usados al vencimiento', async () => {
    const clientId = await newClient('10000007');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    const originalEnd = membership.endDate;
    const frozen = await runWithTenant(tenantId, () =>
      memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 3 }),
    );
    expect(diffDays(frozen.endDate, originalEnd)).toBe(3);

    // Reanudar el mismo día: no usó ninguno de los 3 → el vencimiento vuelve al
    // original y el presupuesto de congelamiento se restaura.
    const resumed = await runWithTenant(tenantId, () =>
      memberships.resume(tenantId, userId, membership.id),
    );
    expect(resumed.status).toBe('ACTIVE');
    expect(resumed.frozenUntil).toBeNull();
    expect(diffDays(resumed.endDate, originalEnd)).toBe(0);
    expect(resumed.frozenDaysUsed).toBe(0);
  });

  it('renovar una membresía congelada reconcilia y encadena desde el vencimiento reconciliado', async () => {
    const clientId = await newClient('10000010');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    const originalEnd = membership.endDate;
    await runWithTenant(tenantId, () =>
      memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 5 }),
    );

    const renewed = await runWithTenant(tenantId, () =>
      memberships.renew(tenantId, userId, { membershipId: membership.id, planId }, false),
    );
    // La extensión del congelamiento no usado (5 días) no se arrastra: el nuevo
    // período encadena desde el vencimiento reconciliado (= el original pre-pausa).
    const expected = computeRenewal(originalEnd, limaToday(), 'MONTH', 1).endDate;
    expect(renewed.status).toBe('ACTIVE');
    expect(renewed.frozenUntil).toBeNull();
    expect(renewed.frozenDaysUsed).toBe(0);
    expect(diffDays(renewed.endDate, expected)).toBe(0);
  });

  it('rechaza congelar más del máximo por período (7 días)', async () => {
    const clientId = await newClient('10000003');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    await expect(
      runWithTenant(tenantId, () =>
        memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 8 }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('no permite congelar con menos de 7 días de vigencia restantes', async () => {
    const clientId = await newClient('10000009');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    // Acorta la vigencia a 3 días restantes (owner, sin RLS) → ya no se puede congelar.
    const now = new Date();
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3));
    await owner.membership.update({ where: { id: membership.id }, data: { endDate: end } });
    await expect(
      runWithTenant(tenantId, () =>
        memberships.freeze(tenantId, userId, { membershipId: membership.id, days: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('la renovación extiende la fecha de vencimiento', async () => {
    const clientId = await newClient('10000004');
    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(tenantId, userId, { clientId, planId }, false),
    );
    const renewed = await runWithTenant(tenantId, () =>
      memberships.renew(tenantId, userId, { membershipId: membership.id, planId }, false),
    );
    expect(diffDays(renewed.endDate, membership.endDate)).toBeGreaterThan(0);
  });

  it('un descuento sin permiso es rechazado (FORBIDDEN); con permiso ajusta el precio', async () => {
    const clientId = await newClient('10000005');
    await expect(
      runWithTenant(tenantId, () =>
        memberships.assign(
          tenantId,
          userId,
          { clientId, planId, discountType: 'STUDENT', discountPercent: 10 },
          false,
        ),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const membership = await runWithTenant(tenantId, () =>
      memberships.assign(
        tenantId,
        userId,
        { clientId, planId, discountType: 'STUDENT', discountPercent: 10 },
        true,
      ),
    );
    expect(Number(membership.priceAgreed)).toBe(90);
  });

  it('RLS: otro tenant no ve las membresías', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'mem-x' });
    createdTenants.push(other.tenantId);
    const visible = await runWithTenant(other.tenantId, () => prisma.db.membership.findMany());
    expect(visible).toHaveLength(0);
  });
});
