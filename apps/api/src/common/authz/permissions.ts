/**
 * Matriz RBAC central. La fuente de verdad vive ahora en `@crm-gym/shared`
 * (`authz/permissions`), para que el frontend reutilice `can()` en sus guards
 * sin duplicar la matriz. Este módulo la re-exporta para el backend; el valor de
 * rol de Prisma (`UserRole`) es estructuralmente idéntico a `Role` de shared.
 */
export { ACTIONS, can, isAction } from '@crm-gym/shared';
export type { Action } from '@crm-gym/shared';
