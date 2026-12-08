import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Contexto de tenant por request/job. Lo alimenta:
 *  - el middleware de la API desde el JWT (requests), o
 *  - `runWithTenant` (jobs por tenant / lookups puntuales), o
 *  - `runAsSystem` (procesos sin tenant; solo seguro con un rol que evada RLS).
 *
 * El `PrismaService` lee este contexto en cada operación y fija el GUC
 * `app.current_tenant` para que las políticas RLS de Postgres filtren las filas.
 */
export interface TenantContext {
  tenantId?: string;
  /** Actor de la request (para auditoría). */
  userId?: string;
  system?: boolean;
}

const storage = new AsyncLocalStorage<TenantContext>();

export function runWithContext<T>(context: TenantContext, fn: () => T): T {
  return storage.run(context, fn);
}

/**
 * Ejecuta `fn` con el tenant fijado en el contexto. Importante: `await fn()` va
 * DENTRO de `storage.run` para que la operación de Prisma (un `PrismaPromise`
 * perezoso) dispare su ejecución mientras el ALS está activo; si se retornara el
 * promise sin await, su `.then` correría fuera del contexto y la extensión RLS
 * no vería el tenant.
 */
export function runWithTenant<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
  const current = storage.getStore();
  return storage.run({ ...current, tenantId }, async () => await fn());
}

export function getCurrentUserId(): string | undefined {
  return storage.getStore()?.userId;
}

export function runAsSystem<T>(fn: () => T): T {
  return storage.run({ system: true }, fn);
}

export function getTenantContext(): TenantContext | undefined {
  return storage.getStore();
}

export function getCurrentTenantId(): string | undefined {
  return storage.getStore()?.tenantId;
}
