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
  // Caja (Fase 2). Egresos solo owner/admin (movimiento sensible).
  'cash:read',
  'cash:open',
  'cash:close',
  'cash:expense',
  // Pagos (Fase 2). Anulación/corrección auditada solo owner/admin (producto §8).
  'payment:read',
  'payment:collect',
  'payment:void',
  // Acceso y asistencia (Fase 2).
  'access:read',
  'access:checkin',
  'attendance:read',
  // Reportes y dashboard (Fase 3). `report:financial` (ingresos, caja) es sensible:
  // solo owner/admin (producto §6: recepción no ve reportes financieros completos).
  'report:read',
  'report:financial',
  'report:export',
  // Comunicación (Fase 3): lista de contacto y seguimiento de envíos. El contacto
  // manual por `wa.me` lo abre el navegador (no hay acción de envío en el servidor).
  'communication:read',
  // Configuración del negocio (Fase 3): settings de mensajería. `update` incluye
  // credenciales de WhatsApp (config sensible): solo owner (producto §6). En Fase 4
  // `settings:update` también cubre la activación de módulos y la config de billing.
  'settings:read',
  'settings:update',
  // Inventario (Fase 4, módulo opcional). Gestión del catálogo (crear/editar) es
  // owner/admin; eliminar (desactivar) solo owner (eliminar datos = sensible, §6).
  // Vender es operación diaria de recepción (producto §6: recepción cobra productos).
  'product:read',
  'product:create',
  'product:update',
  'product:delete',
  'product:sell',
  // Facturación (Fase 4, módulo opcional): ver boletas emitidas (`billing:read`) y
  // reintentar la emisión de una fallida (`billing:retry`, mutación) — ambas
  // owner/admin. La config del OSE la edita solo owner (`settings:update`).
  'billing:read',
  'billing:retry',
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
    // Caja y pagos: admin opera caja, registra egresos y corrige/anula pagos.
    'cash:read',
    'cash:open',
    'cash:close',
    'cash:expense',
    'payment:read',
    'payment:collect',
    'payment:void',
    // Acceso y asistencia.
    'access:read',
    'access:checkin',
    'attendance:read',
    // Reportes: admin ve todo (incluidos financieros) y exporta.
    'report:read',
    'report:financial',
    'report:export',
    // Comunicación: ve el seguimiento y contacta por wa.me.
    'communication:read',
    // Configuración: admin consulta los settings de mensajería, pero NO los edita
    // (credenciales de WhatsApp = configuración sensible, reservada a owner).
    'settings:read',
    // Inventario: admin gestiona el catálogo y vende, pero NO elimina productos
    // (eliminar datos = sensible, reservado a owner; usa desactivar).
    'product:read',
    'product:create',
    'product:update',
    'product:sell',
    // Facturación: admin ve las boletas emitidas y reintenta las fallidas.
    'billing:read',
    'billing:retry',
  ]),
  RECEPTIONIST: new Set<Action>([
    'client:read',
    'client:create',
    'client:update',
    'plan:read',
    'membership:read',
    'membership:assign',
    'membership:renew',
    // Caja y pagos: recepción opera la caja del turno y cobra, pero NO registra
    // egresos ni anula pagos (acciones sensibles reservadas a owner/admin).
    'cash:read',
    'cash:open',
    'cash:close',
    'payment:read',
    'payment:collect',
    // Acceso y asistencia: marca ingresos y ve vencimientos/morosos/riesgo.
    'access:read',
    'access:checkin',
    'attendance:read',
    // Reportes: solo los básicos (no financieros, no exportación).
    'report:read',
    // Comunicación: ve la lista de contacto y contacta por wa.me (manual).
    'communication:read',
    // Inventario: recepción ve el catálogo y vende productos en caja, pero no
    // gestiona el catálogo (crear/editar/eliminar) ni cambia precios/stock.
    'product:read',
    'product:sell',
  ]),
};

export function can(role: Role, action: Action): boolean {
  return ROLE_ACTIONS[role]?.has(action) ?? false;
}

export function isAction(value: string): value is Action {
  return (ACTIONS as readonly string[]).includes(value);
}
