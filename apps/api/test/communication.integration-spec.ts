import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { ClientsModule } from '../src/clients/clients.module.js';
import { ClientsService } from '../src/clients/clients.service.js';
import { CommunicationModule } from '../src/communication/communication.module.js';
import { CommunicationService } from '../src/communication/communication.service.js';
import { updateTenantSettingsSchema } from '@crm-gym/shared';
import { limaToday } from '../src/common/utils/time.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de Comunicación (Fase 3) contra Postgres real: patrón outbox
 * (bienvenida al alta), envío en modo log, recordatorios con dedup por período,
 * settings (sin exponer el token) y aislamiento RLS. pg-boss está deshabilitado
 * (JOBS_ENABLED=false): se invocan los handlers directamente.
 */
describe('Communication (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let communication: CommunicationService;
  let clients: ClientsService;
  let prisma: PrismaService;
  let tenantId = '';
  let userId = '';
  let planId = '';
  let docSeq = 70_000_000;

  const today = limaToday();
  const day = (offset: number): Date => new Date(today.getTime() + offset * 86_400_000);

  async function newClient(phone?: string): Promise<{ id: string }> {
    const documentNumber = String(++docSeq);
    return runWithTenant(tenantId, () =>
      clients.create(tenantId, userId, {
        firstName: 'Socio',
        lastName: documentNumber,
        documentType: 'DNI',
        documentNumber,
        ...(phone ? { phone } : {}),
      }),
    );
  }

  async function giveMembership(clientId: string, endOffset: number): Promise<string> {
    const m = await owner.membership.create({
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
    return m.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppConfigModule,
        PrismaModule,
        AuditModule,
        JobsModule,
        ClientsModule,
        CommunicationModule,
      ],
    }).compile();
    await moduleRef.init();
    communication = moduleRef.get(CommunicationService);
    clients = moduleRef.get(ClientsService);
    prisma = moduleRef.get(PrismaService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'comm' });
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

  it('encola bienvenida (outbox PENDING) al crear un cliente con teléfono', async () => {
    const client = await newClient('987654321');
    const messages = await runWithTenant(tenantId, () =>
      prisma.db.communicationMessage.findMany({ where: { clientId: client.id, type: 'WELCOME' } }),
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe('PENDING');
    expect(messages[0].toPhone).toBe('51987654321');
  });

  it('marca SKIPPED la bienvenida si el cliente no tiene teléfono', async () => {
    const client = await newClient();
    const messages = await runWithTenant(tenantId, () =>
      prisma.db.communicationMessage.findMany({ where: { clientId: client.id, type: 'WELCOME' } }),
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe('SKIPPED');
    expect(messages[0].toPhone).toBeNull();
  });

  it('send() entrega en modo log y marca SENT (sin credenciales reales)', async () => {
    const client = await newClient('987111222');
    const [message] = await runWithTenant(tenantId, () =>
      prisma.db.communicationMessage.findMany({ where: { clientId: client.id, type: 'WELCOME' } }),
    );
    await communication.send(tenantId, message.id);
    const updated = await runWithTenant(tenantId, () =>
      prisma.db.communicationMessage.findUnique({ where: { id: message.id } }),
    );
    expect(updated?.status).toBe('SENT');
    expect(updated?.providerMessageId).toMatch(/^log:/);
    expect(updated?.sentAt).not.toBeNull();
  });

  it('crea recordatorios en los offsets y deduplica por período (idempotente)', async () => {
    const client = await newClient('987333444');
    const membershipId = await giveMembership(client.id, 7); // vence en D-7 → offset 7

    const first = await communication.enqueueExpirationReminders(tenantId);
    expect(first.created).toBeGreaterThanOrEqual(1);

    const second = await communication.enqueueExpirationReminders(tenantId);
    expect(second.created).toBe(0); // dedup por comm_reminder_dedup

    const reminders = await runWithTenant(tenantId, () =>
      prisma.db.communicationMessage.findMany({
        where: { membershipId, type: 'EXPIRATION_REMINDER' },
      }),
    );
    expect(reminders).toHaveLength(1);
    expect(reminders[0].reminderOffset).toBe(7);
    expect(reminders[0].status).toBe('PENDING');
  });

  it('no crea recordatorios si están deshabilitados en settings', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'comm-off' });
    createdTenants.push(other.tenantId);
    const plan = await owner.membershipPlan.create({
      data: {
        tenantId: other.tenantId,
        name: 'Mensual',
        kind: 'TIME_BASED',
        durationUnit: 'MONTH',
        durationValue: 1,
        price: 100,
      },
    });
    const client = await owner.client.create({
      data: {
        tenantId: other.tenantId,
        code: 'C-0001',
        accessCode: randomUUID(),
        firstName: 'Sin',
        lastName: 'Aviso',
        documentType: 'DNI',
        documentNumber: String(++docSeq),
        phone: '987000000',
      },
    });
    await owner.membership.create({
      data: {
        tenantId: other.tenantId,
        clientId: client.id,
        planId: plan.id,
        startDate: day(-23),
        endDate: day(7),
        status: 'ACTIVE',
        priceAgreed: 100,
        frozenDaysUsed: 0,
      },
    });
    await runWithTenant(other.tenantId, () =>
      communication.updateSettings(other.tenantId, other.userId, {
        whatsappEnabled: false,
        whatsappPhoneNumberId: undefined,
        whatsappAccessToken: undefined,
        reminderEnabled: false,
        reminderOffsetsDays: [7, 1],
        welcomeEnabled: true,
        paymentConfirmationEnabled: true,
      }),
    );

    const result = await communication.enqueueExpirationReminders(other.tenantId);
    expect(result.created).toBe(0);
  });

  it('settings: guarda el token pero getSettings nunca lo expone', async () => {
    // Pasa por el schema (frontera del router) para ejercer la normalización de offsets.
    const input = updateTenantSettingsSchema.parse({
      whatsappEnabled: true,
      whatsappPhoneNumberId: '123456789',
      whatsappAccessToken: 'super-secret-token',
      reminderEnabled: true,
      reminderOffsetsDays: [1, 7, 7, 3],
      welcomeEnabled: true,
      paymentConfirmationEnabled: true,
    });
    await runWithTenant(tenantId, () => communication.updateSettings(tenantId, userId, input));
    const view = await runWithTenant(tenantId, () => communication.getSettings(tenantId));
    expect(view.whatsappConfigured).toBe(true);
    expect(view.whatsappPhoneNumberId).toBe('123456789');
    // Normaliza únicos y descendentes.
    expect(view.reminderOffsetsDays).toEqual([7, 3, 1]);
    expect(JSON.stringify(view)).not.toContain('super-secret-token');

    // El token se guarda CIFRADO at-rest (nunca en claro en la BD).
    const stored = await runWithTenant(tenantId, () =>
      prisma.db.tenantSettings.findUnique({ where: { tenantId } }),
    );
    expect(stored?.whatsappAccessToken).toMatch(/^enc:v1:/);
    expect(stored?.whatsappAccessToken).not.toContain('super-secret-token');
  });

  it('RLS: otro tenant no ve los mensajes', async () => {
    const other = await createTenantWithUser(owner, { slugPrefix: 'comm-x' });
    createdTenants.push(other.tenantId);
    const rows = await runWithTenant(other.tenantId, () =>
      prisma.db.communicationMessage.findMany(),
    );
    expect(rows).toHaveLength(0);
  });
});
