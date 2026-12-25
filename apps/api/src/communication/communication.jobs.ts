import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { PgBossService } from '../jobs/pg-boss.service.js';
import {
  QUEUE_EXPIRATION_REMINDERS,
  QUEUE_WHATSAPP_SEND,
  QUEUE_WHATSAPP_SWEEP,
  type WhatsAppSendJob,
} from '../jobs/queues.js';
import { CommunicationService } from './communication.service.js';

/**
 * Registro de jobs de comunicación en pg-boss (Fase 3). Se ejecuta al arrancar la
 * app (tras inicializar los módulos). No-op si los jobs están deshabilitados
 * (`JOBS_ENABLED=false`, p. ej. tests/CI): `PgBossService` no abre conexión.
 *
 * - `whatsapp-send`: worker que consume el outbox (reintentos nativos de pg-boss).
 * - `whatsapp-outbox-sweep`: reencola PENDING atascados (cada 5 min).
 * - `expiration-reminders`: recordatorios de vencimiento (diario 8:00 AM Lima).
 */
@Injectable()
export class CommunicationJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(CommunicationJobs.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly communication: CommunicationService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.pgBoss.enabled) return;

    await this.pgBoss.createQueue(QUEUE_WHATSAPP_SEND);
    await this.pgBoss.createQueue(QUEUE_WHATSAPP_SWEEP);
    await this.pgBoss.createQueue(QUEUE_EXPIRATION_REMINDERS);

    await this.pgBoss.work(QUEUE_WHATSAPP_SEND, async (jobs) => {
      for (const job of jobs) {
        const { tenantId, messageId } = job.data as WhatsAppSendJob;
        await this.communication.send(tenantId, messageId);
      }
    });
    await this.pgBoss.work(QUEUE_WHATSAPP_SWEEP, async () => {
      await this.communication.sweepPendingForAllTenants();
    });
    await this.pgBoss.work(QUEUE_EXPIRATION_REMINDERS, async () => {
      await this.communication.runRemindersForAllTenants();
    });

    // Barredor del outbox cada 5 min; recordatorios diarios a las 8:00 AM (Lima).
    await this.pgBoss.schedule(QUEUE_WHATSAPP_SWEEP, '*/5 * * * *', null);
    await this.pgBoss.schedule(QUEUE_EXPIRATION_REMINDERS, '0 8 * * *', null);

    this.logger.log('Jobs de comunicación registrados.');
  }
}
