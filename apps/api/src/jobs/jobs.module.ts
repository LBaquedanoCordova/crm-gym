import { Global, Module } from '@nestjs/common';
import { PgBossService } from './pg-boss.service.js';

/**
 * Infraestructura de jobs (pg-boss). Global para que cualquier módulo de dominio
 * inyecte `PgBossService` y registre sus propios jobs sin crear ciclos (este
 * módulo no depende de ningún módulo de dominio). Los schedules/workers concretos
 * los registran los módulos de dominio (p. ej. Communication, Memberships).
 */
@Global()
@Module({
  providers: [PgBossService],
  exports: [PgBossService],
})
export class JobsModule {}
