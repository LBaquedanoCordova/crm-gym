import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { getTenantContext } from './tenant-context.js';

/** Cliente transaccional de Prisma (el que reciben los callbacks de `withTenant`). */
export type TenantTx = Prisma.TransactionClient;

/**
 * Extensión RLS para operaciones de modelo sueltas: antes de cada operación abre
 * una transacción interactiva, fija `app.current_tenant` y re-despacha la query
 * sobre ese `tx` (misma conexión → el GUC aplica). Así las políticas RLS filtran
 * por tenant sin que los servicios tengan que fijar nada manualmente.
 *
 * - Con tenant en contexto: la operación corre dentro de la transacción con el GUC.
 * - Sin tenant: corre tal cual; las tablas con RLS no devuelven filas (fail-closed),
 *   y las tablas de registro (p. ej. `tenants`) siguen accesibles.
 *
 * `base`/`tx` son el cliente SIN extender: `tx[model][op]` no reentra en la
 * extensión (sin recursión). `set_config(..., true)` es LOCAL a la transacción,
 * así que la conexión del pool queda limpia tras el COMMIT.
 *
 * Para mutaciones que deben commitear junto a otras escrituras (p. ej. su
 * auditoría), usar `PrismaService.withTenant` (unidad de trabajo atómica).
 */
function createRlsExtension(base: PrismaClient) {
  return Prisma.defineExtension({
    name: 'rls',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const context = getTenantContext();
          if (!context?.tenantId) {
            return query(args);
          }
          const delegate = model.charAt(0).toLowerCase() + model.slice(1);
          return base.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT set_config('app.current_tenant', ${context.tenantId}, true)`;
            // Re-despacho de la operación del modelo sobre la conexión de la tx.
            return (tx as unknown as Record<string, Record<string, (a: unknown) => unknown>>)[
              delegate
            ][operation](args);
          });
        },
      },
    },
  });
}

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly base = new PrismaClient();

  /** Cliente extendido (RLS auto-escopado por el ALS). Los servicios usan `prisma.db.<model>...`. */
  readonly db = this.base.$extends(createRlsExtension(this.base));

  /**
   * Unidad de trabajo transaccional para un tenant: abre una transacción
   * interactiva, fija `app.current_tenant` una vez y ejecuta `fn` con el cliente
   * `tx`. Todas las escrituras del callback (el cambio + su auditoría) commitean
   * o se revierten juntas, bajo RLS. Es el patrón para mutaciones auditadas.
   */
  withTenant<T>(tenantId: string, fn: (tx: TenantTx) => Promise<T>): Promise<T> {
    return this.base.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, true)`;
      return fn(tx);
    });
  }

  async onModuleInit(): Promise<void> {
    await this.base.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.base.$disconnect();
  }

  /** Verificación de conectividad para el readiness check (sin tocar RLS). */
  async ping(): Promise<void> {
    await this.base.$queryRawUnsafe('SELECT 1');
  }
}

export type ExtendedPrismaClient = PrismaService['db'];
