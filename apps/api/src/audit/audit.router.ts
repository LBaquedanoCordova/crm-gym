import { Injectable } from '@nestjs/common';
import { auditSearchSchema } from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { AuditService } from './audit.service.js';
import { toPublicAuditEntry } from './audit.view.js';

@Injectable()
export class AuditRouter {
  constructor(private readonly audit: AuditService) {}

  build() {
    return router({
      // Registro de auditoría: quién hizo qué y cuándo (OWNER/ADMIN).
      list: actionProcedure('audit:read')
        .input(auditSearchSchema)
        .query(async ({ ctx, input }) => {
          const result = await this.audit.list(ctx.user.tenantId, input);
          return {
            items: result.items.map(toPublicAuditEntry),
            total: result.total,
            page: result.page,
            pageSize: result.pageSize,
          };
        }),
    });
  }
}
