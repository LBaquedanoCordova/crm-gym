import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { ActiveModules, OptionalModule, UpdateModulesInput } from '@crm-gym/shared';
import { OPTIONAL_MODULE_LABELS } from '@crm-gym/shared';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Activación de módulos opcionales por negocio (Fase 4). Los flags viven en
 * `TenantSettings` (1:1 con el tenant, RLS). `active` lo consulta cualquier rol (para
 * el gating de nav/feature en el front); `update` es solo owner (`settings:update`).
 * `requireEnabled` es el guard de módulo que usan los servicios de Inventory/Billing:
 * aunque el RBAC del rol permita la acción, si el módulo está desactivado falla
 * PRECONDITION_FAILED (un módulo apagado no opera ni aparece en la UI).
 */
@Injectable()
export class ModulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async active(tenantId: string): Promise<ActiveModules> {
    const settings = await this.prisma.db.tenantSettings.findUnique({
      where: { tenantId },
      select: { inventoryEnabled: true, billingEnabled: true },
    });
    return {
      inventory: settings?.inventoryEnabled ?? false,
      billing: settings?.billingEnabled ?? false,
    };
  }

  async isEnabled(tenantId: string, module: OptionalModule): Promise<boolean> {
    const active = await this.active(tenantId);
    return active[module];
  }

  async requireEnabled(tenantId: string, module: OptionalModule): Promise<void> {
    if (!(await this.isEnabled(tenantId, module))) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: `El módulo "${OPTIONAL_MODULE_LABELS[module]}" no está activo para este negocio.`,
      });
    }
  }

  async update(
    tenantId: string,
    userId: string,
    input: UpdateModulesInput,
  ): Promise<ActiveModules> {
    // Misma invariante que billing.updateConfig (regla única en el servidor): no puede
    // quedar billingEnabled=true sin RUC, o cada venta encolaría boletas que fallan al
    // emitir. El switch de módulos no envía RUC, así que se valida contra el guardado.
    if (input.billingEnabled) {
      const settings = await this.prisma.db.tenantSettings.findUnique({
        where: { tenantId },
        select: { billingRuc: true },
      });
      if (!settings?.billingRuc) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Configura el RUC del emisor en Facturación antes de activar el módulo.',
        });
      }
    }

    return this.prisma.withTenant(tenantId, async (tx) => {
      const row = await tx.tenantSettings.upsert({
        where: { tenantId },
        create: {
          tenantId,
          inventoryEnabled: input.inventoryEnabled,
          billingEnabled: input.billingEnabled,
        },
        update: {
          inventoryEnabled: input.inventoryEnabled,
          billingEnabled: input.billingEnabled,
        },
        select: { inventoryEnabled: true, billingEnabled: true },
      });
      await this.audit.record(
        {
          action: 'modules.update',
          entity: 'tenant_settings',
          userId,
          metadata: {
            inventoryEnabled: input.inventoryEnabled,
            billingEnabled: input.billingEnabled,
          },
        },
        tx,
      );
      return { inventory: row.inventoryEnabled, billing: row.billingEnabled };
    });
  }
}
