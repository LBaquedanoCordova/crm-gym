import { Injectable } from '@nestjs/common';
import { can, clientIdSchema, collectMembershipSchema, voidPaymentSchema } from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { PaymentsService } from './payments.service.js';
import { toPublicPayment, toReceiptView } from './payment.view.js';

@Injectable()
export class PaymentsRouter {
  constructor(private readonly payments: PaymentsService) {}

  build() {
    return router({
      // Cobro atómico: activa/renueva la membresía y registra el pago + recibo.
      collect: actionProcedure('payment:collect')
        .input(collectMembershipSchema)
        .mutation(async ({ ctx, input }) => {
          const payment = await this.payments.collect(
            ctx.user.tenantId,
            ctx.user.id,
            input,
            can(ctx.user.role, 'membership:discount'),
          );
          return { paymentId: payment.id, receipt: toReceiptView(payment) };
        }),

      // Anulación/corrección auditada de un pago del turno abierto (owner/admin).
      void: actionProcedure('payment:void')
        .input(voidPaymentSchema)
        .mutation(async ({ ctx, input }) => {
          const payment = await this.payments.void(ctx.user.tenantId, ctx.user.id, input);
          return toPublicPayment(payment);
        }),

      // Historial de pagos de un cliente (para la ficha).
      byClient: actionProcedure('payment:read')
        .input(clientIdSchema)
        .query(async ({ ctx, input }) => {
          const payments = await this.payments.byClient(ctx.user.tenantId, input.id);
          return payments.map(toPublicPayment);
        }),
    });
  }
}
