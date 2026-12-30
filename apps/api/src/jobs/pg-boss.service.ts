import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import PgBoss from 'pg-boss';
import { AppConfigService } from '../config/app-config.service.js';

/** Handler de trabajos: recibe el lote de jobs (batchSize por defecto 1). */
export type JobHandler = (jobs: PgBoss.Job[]) => Promise<void>;

/**
 * Servicio de jobs programados (Fase 3), sobre pg-boss (cola en PostgreSQL, sin
 * Redis). Encapsula el ciclo de vida de pg-boss y expone una API mínima
 * (`createQueue`/`schedule`/`work`/`publish`). Sin dependencias de dominio, para
 * que los módulos de dominio lo importen y registren sus propios jobs sin ciclos.
 *
 * - Se conecta con el rol OWNER (`DATABASE_MIGRATION_URL`): pg-boss crea su schema
 *   `pgboss` y los jobs operan cross-tenant (los handlers fijan el tenant con
 *   `runWithTenant` por negocio para las escrituras bajo RLS).
 * - In-process en el contenedor API (monolito modular). Caveat multi-réplica
 *   (doble disparo del cron al escalar) → lock/single-scheduler en Fase 5.
 * - `JOBS_ENABLED=false` (tests/CI) lo deja deshabilitado: todas las operaciones
 *   son no-ops, sin abrir conexiones ni crear el schema.
 */
@Injectable()
export class PgBossService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PgBossService.name);
  private boss: PgBoss | null = null;

  constructor(private readonly config: AppConfigService) {}

  /** `true` si pg-boss está activo (JOBS_ENABLED y con conexión owner disponible). */
  get enabled(): boolean {
    return this.boss !== null;
  }

  async onModuleInit(): Promise<void> {
    if (!this.config.get('JOBS_ENABLED')) {
      this.logger.log('Jobs deshabilitados (JOBS_ENABLED=false).');
      return;
    }
    const connectionString = this.config.get('DATABASE_MIGRATION_URL');
    if (!connectionString) {
      this.logger.warn('JOBS_ENABLED=true pero falta DATABASE_MIGRATION_URL: jobs deshabilitados.');
      return;
    }
    const boss = new PgBoss({ connectionString, schema: 'pgboss' });
    boss.on('error', (error) => this.logger.error('pg-boss error', error));
    await boss.start();
    this.boss = boss;
    this.logger.log('pg-boss iniciado.');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.boss) {
      await this.boss.stop({ graceful: true });
      this.boss = null;
    }
  }

  /** Crea (idempotente) una cola. No-op si los jobs están deshabilitados. */
  async createQueue(name: string): Promise<void> {
    if (!this.boss) return;
    await this.boss.createQueue(name);
  }

  /** Programa una cola por cron (TZ configurable). No-op si está deshabilitado. */
  async schedule(
    name: string,
    cron: string,
    data: object | null,
    tz = 'America/Lima',
  ): Promise<void> {
    if (!this.boss) return;
    await this.boss.schedule(name, cron, data ?? undefined, { tz });
  }

  /** Registra un worker para una cola. No-op si está deshabilitado. */
  async work(name: string, handler: JobHandler): Promise<void> {
    if (!this.boss) return;
    await this.boss.work(name, handler);
  }

  /**
   * Publica un job en una cola (best-effort). `singletonKey` deduplica jobs activos
   * con la misma clave (p. ej. el id del mensaje del outbox). `options` permite fijar
   * reintentos con backoff (`retryLimit`/`retryDelay`/`retryBackoff`) por job. No-op
   * si está deshabilitado; los errores se tragan (el barredor reintenta).
   */
  async publish(
    name: string,
    data: object,
    singletonKey?: string,
    options?: PgBoss.SendOptions,
  ): Promise<void> {
    if (!this.boss) return;
    try {
      await this.boss.send(name, data, {
        ...(options ?? {}),
        ...(singletonKey ? { singletonKey } : {}),
      });
    } catch (error) {
      this.logger.warn(`No se pudo publicar en "${name}": ${String(error)}`);
    }
  }
}
