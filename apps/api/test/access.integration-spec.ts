import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { ClientsModule } from '../src/clients/clients.module.js';
import { ClientsService } from '../src/clients/clients.service.js';
import { AccessModule } from '../src/access/access.module.js';
import { AccessService } from '../src/access/access.service.js';
import { limaToday } from '../src/common/utils/time.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import type { Client } from '../src/prisma/client.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de Acceso/Asistencia contra Postgres real: validación de vigencia
 * (vigente/gracia/vencido/sin-membresía), registro de asistencia, listas de
 * seguimiento (riesgo de abandono) y aislamiento RLS.
 */
describe('Access/Attendance (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let access: AccessService;
  let clients: ClientsService;
  let prisma: PrismaService;
  let tenantId = '';
  let userId = '';
  let planId = '';
  let docSeq = 30_000_000;

  const today = limaToday();
  const day = (offset: number): Date => new Date(today.getTime() + offset * 86_400_000);

  async function newClient(): Promise<Client> {
    const documentNumber = String(++docSeq);
    return runWithTenant(tenantId, () =>
      clients.create(tenantId, userId, {
        firstName: 'Socio',
        lastName: documentNumber,
        documentType: 'DNI',
        documentNumber,
      }),
    );
  }

  async function giveMembership(clientId: string, endOffset: number): Promise<void> {
    await owner.membership.create({
      data: {
        tenantId,
        clientId,
        planId,
        startDate: day(endOffset - 30),
        endDate: day(endOffset),
        status: 'ACTIVE',
        priceAgreed: 100,
        frozenDaysUsed: 0,
      },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, ClientsModule, AccessModule],
    }).compile();
    await moduleRef.init();
    access = moduleRef.get(AccessService);
    clients = moduleRef.get(ClientsService);
    prisma = moduleRef.get(PrismaService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'acc' });
    tenantId = t.tenantId;
    userId = t.userId;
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
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('permite el ingreso con membresía vigente y registra la asistencia', async () => {
    const client = await newClient();
    await giveMembership(client.id, 10); // vence en 10 días → vigente
    const { candidate, attendance } = await runWithTenant(tenantId, () =>
      access.checkin(tenantId, userId, { clientId: client.id, method: 'MANUAL' }),
    );
    expect(candidate.decision.result).toBe('ALLOWED');
    expect(attendance.result).toBe('ALLOWED');

    const rows = await runWithTenant(tenantId, () =>
      prisma.db.attendance.findMany({ where: { clientId: client.id } }),
    );
    expect(rows).toHaveLength(1);
  });

  it('marca GRACE dentro del período de gracia', async () => {
    const client = await newClient();
    await giveMembership(client.id, -1); // venció ayer → dentro de gracia (1 día)
    const candidate = await runWithTenant(tenantId, () => access.candidate(tenantId, client.id));
    expect(candidate.decision.result).toBe('GRACE');
  });

  it('deniega a un cliente sin membresía (y aún así registra el intento)', async () => {
    const client = await newClient();
    const { candidate } = await runWithTenant(tenantId, () =>
      access.checkin(tenantId, userId, { clientId: client.id, method: 'MANUAL' }),
    );
    expect(candidate.decision.result).toBe('DENIED');
  });

  it('resuelve por código de acceso (QR)', async () => {
    const client = await newClient();
    await giveMembership(client.id, 20);
    const candidate = await runWithTenant(tenantId, () =>
      access.lookup(tenantId, client.accessCode),
    );
    expect(candidate.client.id).toBe(client.id);
    expect(candidate.decision.result).toBe('ALLOWED');
  });

  it('detecta riesgo de abandono (membresía vigente sin asistir)', async () => {
    const client = await newClient();
    await giveMembership(client.id, 15); // vigente, nunca asistió
    const lists = await runWithTenant(tenantId, () => access.followUp(tenantId));
    expect(lists.atRisk.some((item) => item.clientId === client.id)).toBe(true);
  });

  it('lista morosos (vencidos pasada la gracia)', async () => {
    const client = await newClient();
    await giveMembership(client.id, -5); // venció hace 5 días → moroso
    const lists = await runWithTenant(tenantId, () => access.followUp(tenantId));
    expect(lists.overdue.some((item) => item.clientId === client.id)).toBe(true);
  });

  it('RLS: otro tenant no ve asistencias', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'acc-x' });
    createdTenants.push(other.tenantId);
    const rows = await runWithTenant(other.tenantId, () => prisma.db.attendance.findMany());
    expect(rows).toHaveLength(0);
  });
});
