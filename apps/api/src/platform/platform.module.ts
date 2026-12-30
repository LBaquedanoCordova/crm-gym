import { Module } from '@nestjs/common';
import { ModulesService } from './modules.service.js';
import { PlatformRouter } from './platform.router.js';

/**
 * Plataforma (Fase 4): activación de módulos opcionales por negocio. `ModulesService`
 * se exporta para que Inventory/Billing lo usen como guard de módulo (`requireEnabled`).
 * Depende solo de infraestructura global (Prisma, Audit).
 */
@Module({
  providers: [ModulesService, PlatformRouter],
  exports: [ModulesService, PlatformRouter],
})
export class PlatformModule {}
