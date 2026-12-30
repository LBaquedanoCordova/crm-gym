import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { ReportsRouter } from './reports.router.js';
import { ReportsService } from './reports.service.js';

/**
 * Reportes y dashboard (Fase 3). Reutiliza Access para las listas de seguimiento
 * (morosidad) y las estadísticas de asistencia. Sin estado propio: solo consultas
 * agregadas y exportación.
 */
@Module({
  imports: [AccessModule, PlatformModule],
  providers: [ReportsService, ReportsRouter],
  exports: [ReportsRouter],
})
export class ReportsModule {}
