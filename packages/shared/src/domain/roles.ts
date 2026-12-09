/**
 * Roles del dominio. Debe mantenerse en sincronía con el enum `UserRole` de
 * Prisma (apps/api/prisma/schema.prisma): el backend usa el enum como fuente de
 * verdad; el frontend (que no conoce Prisma) consume estas constantes para
 * comparaciones de rol y etiquetas visibles, sin literales sueltos.
 */
export const ROLES = ['OWNER', 'ADMIN', 'RECEPTIONIST'] as const;

export type Role = (typeof ROLES)[number];

/** Etiquetas en español (Perú) para mostrar el rol en la UI. */
export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Dueño',
  ADMIN: 'Administrador',
  RECEPTIONIST: 'Recepción',
};

/** Roles con permiso para gestionar al equipo (coincide con la matriz RBAC del backend). */
export const TEAM_MANAGER_ROLES: readonly Role[] = ['OWNER', 'ADMIN'];

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function roleLabel(role: string): string {
  return isRole(role) ? ROLE_LABELS[role] : role;
}
