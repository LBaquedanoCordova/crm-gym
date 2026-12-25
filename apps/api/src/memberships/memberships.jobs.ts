import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { PgBossService } from '../jobs/pg-boss.service.js';
import { QUEUE_MEMBERSHIP_EXPIRATION } from '../jobs/queues.js';
import { MembershipsService } from './memberships.service.js';

/**
 * Registro del job de normalización de membresías en pg-boss (Fase 3). Diario a las
 * 6:00 AM (Lima), antes de los recordatorios de las 8:00 AM, para que estos vean los
 * estados ya normalizados. No-op si los jobs están deshabilitados (tests/CI).
 */
@Injectable()
export class MembershipJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(MembershipJobs.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly memberships: MembershipsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.pgBoss.enabled) return;

    await this.pgBoss.createQueue(QUEUE_MEMBERSHIP_EXPIRATION);
    await this.pgBoss.work(QUEUE_MEMBERSHIP_EXPIRATION, async () => {
      await this.memberships.runDailyNormalizationForAllTenants();
    });
    await this.pgBoss.schedule(QUEUE_MEMBERSHIP_EXPIRATION, '0 6 * * *', null);

    this.logger.log('Job de normalización de membresías registrado (6:00 AM Lima).');
  }
}
