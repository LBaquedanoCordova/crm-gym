import { Module } from '@nestjs/common';
import { AccessRouter } from './access.router.js';
import { AccessService } from './access.service.js';

/** Acceso y asistencia (Fase 2): validación de ingreso, check-in y seguimiento. */
@Module({
  providers: [AccessService, AccessRouter],
  exports: [AccessService, AccessRouter],
})
export class AccessModule {}
