import { Injectable } from '@nestjs/common';
import { listInvoicesSchema, retryInvoiceSchema, updateBillingConfigSchema } from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { BillingService } from './billing.service.js';

/**
 * Router de facturación electrónica (Fase 4, módulo Billing). Seguimiento de boletas
 * (estado del outbox, `billing:read`) y reemisión manual de fallidas (mutación,
 * `billing:retry`) — ambas owner/admin; configuración del emisor/OSE en lectura
 * (owner/admin) y edición (solo owner, `settings:update`). El token del OSE nunca
 * sale por la API.
 */
@Injectable()
export class BillingRouter {
  constructor(private readonly billing: BillingService) {}

  build() {
    return router({
      invoices: router({
        list: actionProcedure('billing:read')
          .input(listInvoicesSchema)
          .query(({ ctx, input }) => this.billing.listInvoices(ctx.user.tenantId, input.status)),

        retry: actionProcedure('billing:retry')
          .input(retryInvoiceSchema)
          .mutation(({ ctx, input }) =>
            this.billing.retry(ctx.user.tenantId, ctx.user.id, input.id),
          ),
      }),

      config: router({
        get: actionProcedure('settings:read').query(({ ctx }) =>
          this.billing.getConfig(ctx.user.tenantId),
        ),

        update: actionProcedure('settings:update')
          .input(updateBillingConfigSchema)
          .mutation(({ ctx, input }) =>
            this.billing.updateConfig(ctx.user.tenantId, ctx.user.id, input),
          ),
      }),
    });
  }
}
