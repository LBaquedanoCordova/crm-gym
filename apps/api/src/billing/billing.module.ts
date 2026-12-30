import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { SecretCipherService } from '../common/crypto/secret-cipher.service.js';
import { BillingJobs } from './billing.jobs.js';
import { BillingRouter } from './billing.router.js';
import { BillingService } from './billing.service.js';
import { LogInvoiceProvider, OseInvoiceProvider } from './invoice.provider.js';

/**
 * Facturación electrónica (Fase 4, módulo opcional). Emite boletas SUNAT vía el OSE
 * con el patrón outbox (resiliencia). Depende de la infraestructura de jobs (global).
 * Payments e Inventory importan este módulo para encolar la boleta en el cobro/venta
 * (sin ciclo: Billing no depende de ellos).
 */
@Module({
  imports: [JobsModule, PlatformModule],
  providers: [
    BillingService,
    BillingRouter,
    BillingJobs,
    OseInvoiceProvider,
    LogInvoiceProvider,
    SecretCipherService,
  ],
  exports: [BillingService, BillingRouter],
})
export class BillingModule {}
