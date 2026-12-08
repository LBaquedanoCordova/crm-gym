import { UserRole } from '../../prisma/client.js';

/**
 * Matriz RBAC central (única fuente de verdad). Cada procedimiento tRPC declara
 * la acción que exige; `can()` decide. Default-deny: lo que no está listado,
 * se niega. Migrable a "permisos configurables por negocio" (fase futura) sin
 * reescribir los procedimientos.
 *
 * Las acciones crecen por fase. Fase 0 cubre la gestión de usuarios internos.
 */
export const ACTIONS = [
  'user:read',
  'user:create',
  'user:update',
  'user:delete',
] as const;

export type Action = (typeof ACTIONS)[number];

const ROLE_ACTIONS: Record<UserRole, ReadonlySet<Action>> = {
  OWNER: new Set<Action>(['user:read', 'user:create', 'user:update', 'user:delete']),
  ADMIN: new Set<Action>(['user:read', 'user:create', 'user:update']),
  RECEPTIONIST: new Set<Action>([]),
};

export function can(role: UserRole, action: Action): boolean {
  return ROLE_ACTIONS[role].has(action);
}
