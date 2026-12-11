import type { Role } from '../domain/roles.js';

/**
 * Matriz RBAC central (única fuente de verdad), compartida por backend y frontend.
 * Cada procedimiento tRPC declara la acción que exige; `can()` decide. Default-deny:
 * lo que no está listado explícitamente, se niega. El frontend reutiliza `can()`
 * en los guards de ruta y para ocultar acciones por rol (el servidor siempre
 * revalida: el guard del front es solo UX).
 *
 * Migrable a "permisos configurables por negocio" (fase futura) sin reescribir
 * los procedimientos.
 */
export const ACTIONS = [
  // Usuarios internos (Fase 0/1).
  'user:read',
  'user:create',
  'user:update',
  'user:delete',
  // Clientes (Fase 1).
  'client:read',
  'client:create',
  'client:update',
  'client:delete',
  // Catálogo de planes (Fase 1). Configurar precios es sensible => solo OWNER.
  'plan:read',
  'plan:create',
  'plan:update',
  'plan:delete',
  // Membresías (Fase 1).
  'membership:read',
  'membership:assign',
  'membership:renew',
  'membership:freeze',
  'membership:discount',
  'membership:cancel',
  // Auditoría (Fase 1).
  'audit:read',
] as const;

export type Action = (typeof ACTIONS)[number];

/**
 * Permisos por rol (definición de producto §6). Recepción opera el día a día
 * (clientes, asignar/renovar membresías) pero no aplica descuentos, no congela,
 * no gestiona usuarios ni ve auditoría. Admin hace casi todo salvo configuración
 * sensible (cambiar precios de planes, eliminar datos). Owner, todo.
 */
const ROLE_ACTIONS: Record<Role, ReadonlySet<Action>> = {
  OWNER: new Set<Action>(ACTIONS),
  ADMIN: new Set<Action>([
    'user:read',
    'user:create',
    'user:update',
    'client:read',
    'client:create',
    'client:update',
    'plan:read',
    'membership:read',
    'membership:assign',
    'membership:renew',
    'membership:freeze',
    'membership:discount',
    'membership:cancel',
    'audit:read',
  ]),
  RECEPTIONIST: new Set<Action>([
    'client:read',
    'client:create',
    'client:update',
    'plan:read',
    'membership:read',
    'membership:assign',
    'membership:renew',
  ]),
};

export function can(role: Role, action: Action): boolean {
  return ROLE_ACTIONS[role]?.has(action) ?? false;
}

export function isAction(value: string): value is Action {
  return (ACTIONS as readonly string[]).includes(value);
}
