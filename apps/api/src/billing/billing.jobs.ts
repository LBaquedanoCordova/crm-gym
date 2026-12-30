import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { PgBossService } from '../jobs/pg-boss.service.js';
import { QUEUE_INVOICE_ISSUE, QUEUE_INVOICE_SWEEP, type InvoiceIssueJob } from '../jobs/queues.js';
import { BillingService } from './billing.service.js';

/**
 * Registro de jobs de facturación en pg-boss (Fase 4, patrón outbox). Espejo de
 * `CommunicationJobs`. No-op si los jobs están deshabilitados (`JOBS_ENABLED=false`).
 *
 * - `invoice-issue`: worker que emite la boleta ante el OSE. Los reintentos con
 *   backoff se configuran al publicar (ver `BillingService.publishIssue`); un error
 *   que se relanza aquí hace que pg-boss reintente según esa política.
 * - `invoice-outbox-sweep`: reencola boletas PENDING atascadas (cada 5 min).
 */
@Injectable()
export class BillingJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(BillingJobs.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly billing: BillingService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.pgBoss.enabled) return;

    await this.pgBoss.createQueue(QUEUE_INVOICE_ISSUE);
    await this.pgBoss.createQueue(QUEUE_INVOICE_SWEEP);

    await this.pgBoss.work(QUEUE_INVOICE_ISSUE, async (jobs) => {
      for (const job of jobs) {
        const { tenantId, invoiceId } = job.data as InvoiceIssueJob;
        await this.billing.issue(tenantId, invoiceId);
      }
    });
    await this.pgBoss.work(QUEUE_INVOICE_SWEEP, async () => {
      await this.billing.sweepPendingForAllTenants();
    });

    await this.pgBoss.schedule(QUEUE_INVOICE_SWEEP, '*/5 * * * *', null);

    this.logger.log('Jobs de facturación registrados.');
  }
}
