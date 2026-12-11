import { Global, Module } from '@nestjs/common';
import { AuditRouter } from './audit.router.js';
import { AuditService } from './audit.service.js';

@Global()
@Module({
  providers: [AuditService, AuditRouter],
  exports: [AuditService, AuditRouter],
})
export class AuditModule {}
