import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { AuditModule } from '../src/audit/audit.module.js';
import { PlatformModule } from '../src/platform/platform.module.js';
import { ModulesService } from '../src/platform/modules.service.js';
import { runWithTenant } from '../src/prisma/tenant-context.js';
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
});
