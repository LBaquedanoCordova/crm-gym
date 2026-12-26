import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { CommunicationModule } from '../communication/communication.module.js';
import { MembershipsModule } from '../memberships/memberships.module.js';
import { CashService } from './cash.service.js';
import { CashRouter } from './cash.router.js';
import { PaymentsService } from './payments.service.js';
import { PaymentsRouter } from './payments.router.js';

/**
 * Caja y pagos (Fase 2). Importa MembershipsModule porque el cobro atómico
 * (`PaymentsService.collect`) compone la asignación/renovación de membresía con
 * el registro del pago en una sola transacción.
 */
@Module({
  imports: [MembershipsModule, CommunicationModule, BillingModule],
  providers: [CashService, CashRouter, PaymentsService, PaymentsRouter],
  exports: [CashService, CashRouter, PaymentsService, PaymentsRouter],
})
export class PaymentsModule {}
