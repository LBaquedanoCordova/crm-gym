import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { PlatformModule } from '../src/platform/platform.module.js';
import { ModulesService } from '../src/platform/modules.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
import { createTenantBaseData } from '../prisma/tenant-factory.js';
import { createOwnerClient, createTenantWithUser, cleanupTenants } from './helpers/tenant.js';

/**
 * Integración de activación de módulos (Fase 4) contra Postgres real. El foco es la
 * invariante compartida con billing.updateConfig: activar Facturación exige un RUC
 * configurado, de modo que no quede billingEnabled=true con billingRuc=null (que haría
 * fallar toda boleta). El switch de módulos no envía RUC, así que valida el guardado.
 */
describe('Modules (integración)', () => {
  const owner = createOwnerClient();
  const createdTenants: string[] = [];
  let modules: ModulesService;
  let tenantId = '';
  let userId = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule, AuditModule, PlatformModule],
    }).compile();
    await moduleRef.init();
    modules = moduleRef.get(ModulesService);

    const t = await createTenantWithUser(owner, { slugPrefix: 'mod' });
    tenantId = t.tenantId;
    userId = t.userId;
    createdTenants.push(t.tenantId);
  });

  afterAll(async () => {
    await cleanupTenants(owner, createdTenants);
    await owner.$disconnect();
  });

  it('activar Inventario no exige RUC', async () => {
    const active = await runWithTenant(tenantId, () =>
      modules.update(tenantId, userId, { inventoryEnabled: true, billingEnabled: false }),
    );
    expect(active.inventory).toBe(true);
    expect(active.billing).toBe(false);
  });

  it('activar Facturación sin RUC guardado falla (PRECONDITION_FAILED) y no la activa', async () => {
    await expect(
      runWithTenant(tenantId, () =>
        modules.update(tenantId, userId, { inventoryEnabled: true, billingEnabled: true }),
      ),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });

    const row = await owner.tenantSettings.findUniqueOrThrow({ where: { tenantId } });
    expect(row.billingEnabled).toBe(false);
  });

  it('con RUC guardado, activar Facturación funciona', async () => {
    await owner.tenantSettings.update({
      where: { tenantId },
      data: { billingRuc: '20123456789' },
    });
    const active = await runWithTenant(tenantId, () =>
      modules.update(tenantId, userId, { inventoryEnabled: true, billingEnabled: true }),
    );
    expect(active.billing).toBe(true);
  });

  /**
   * Fix B (Fase 4): la misma invariante del servidor rige el alta (seed/onboarding).
   * `createTenantBaseData` no debe poder nacer con Billing activo y sin RUC válido.
   */
  describe('createTenantBaseData (alta de negocio) respeta la invariante de RUC', () => {
    type TenantInput = Parameters<typeof createTenantBaseData>[1];
    function baseInput(overrides: Pick<TenantInput, 'modules' | 'billing'>): TenantInput {
      const unique = randomUUID().slice(0, 8);
      return {
        slug: `alta-${unique}`,
        name: `Alta ${unique}`,
        owner: {
          email: `owner-${unique}@example.com`,
          password: 'Secret123!',
          firstName: 'Alta',
          lastName: 'Owner',
        },
        ...overrides,
      };
    }

    it('activar Billing sin RUC lanza y no crea el negocio', async () => {
      const input = baseInput({ modules: { billing: true } });
      await expect(createTenantBaseData(owner, input)).rejects.toThrow(/RUC/i);
      const leftover = await owner.tenant.findUnique({ where: { slug: input.slug } });
      expect(leftover).toBeNull();
    });

    it('activar Billing con RUC válido crea y persiste la config', async () => {
      const input = baseInput({
        modules: { billing: true },
        billing: { ruc: '20123456789', legalName: 'Gimnasio Alta SAC', series: 'B001' },
      });
      const result = await createTenantBaseData(owner, input);
      createdTenants.push(result.tenantId);
      const settings = await owner.tenantSettings.findUniqueOrThrow({
        where: { tenantId: result.tenantId },
      });
      expect(settings.billingEnabled).toBe(true);
      expect(settings.billingRuc).toBe('20123456789');
    });
  });
});
