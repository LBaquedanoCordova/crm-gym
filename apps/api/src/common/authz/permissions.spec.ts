import { UserRole } from '../../prisma/client.js';
import { can } from './permissions.js';

describe('Matriz RBAC (can)', () => {
  it('OWNER puede todo (usuarios, clientes, planes, membresías, auditoría)', () => {
    for (const action of [
      'user:delete',
      'client:delete',
      'plan:create',
      'plan:update',
      'plan:delete',
      'membership:discount',
      'membership:cancel',
      'audit:read',
    ] as const) {
      expect(can(UserRole.OWNER, action)).toBe(true);
    }
  });

  it('ADMIN opera casi todo salvo configuración sensible (precios, eliminar datos)', () => {
    expect(can(UserRole.ADMIN, 'client:create')).toBe(true);
    expect(can(UserRole.ADMIN, 'membership:freeze')).toBe(true);
    expect(can(UserRole.ADMIN, 'membership:discount')).toBe(true);
    expect(can(UserRole.ADMIN, 'audit:read')).toBe(true);
    // No cambia precios de planes ni elimina datos.
    expect(can(UserRole.ADMIN, 'plan:create')).toBe(false);
    expect(can(UserRole.ADMIN, 'plan:update')).toBe(false);
    expect(can(UserRole.ADMIN, 'user:delete')).toBe(false);
    expect(can(UserRole.ADMIN, 'client:delete')).toBe(false);
  });

  it('RECEPTIONIST opera el día a día pero no aplica descuentos ni congela', () => {
    expect(can(UserRole.RECEPTIONIST, 'client:create')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'client:update')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'membership:assign')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'membership:renew')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'plan:read')).toBe(true);
    // No descuentos, no congelar, no usuarios, no auditoría, no eliminar.
    expect(can(UserRole.RECEPTIONIST, 'membership:discount')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'membership:freeze')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'user:read')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'audit:read')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'client:delete')).toBe(false);
  });

  it('Caja y pagos (Fase 2): recepción opera caja y cobra, pero no egresa ni anula', () => {
    // Recepción: abre/cierra caja y cobra.
    for (const action of ['cash:read', 'cash:open', 'cash:close', 'payment:collect'] as const) {
      expect(can(UserRole.RECEPTIONIST, action)).toBe(true);
    }
    // Recepción: NO registra egresos ni anula pagos (reservado a owner/admin).
    expect(can(UserRole.RECEPTIONIST, 'cash:expense')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'payment:void')).toBe(false);
    // Admin sí puede egresar y anular (corregir pagos).
    expect(can(UserRole.ADMIN, 'cash:expense')).toBe(true);
    expect(can(UserRole.ADMIN, 'payment:void')).toBe(true);
    // Owner, todo.
    expect(can(UserRole.OWNER, 'cash:expense')).toBe(true);
    expect(can(UserRole.OWNER, 'payment:void')).toBe(true);
  });

  it('Acceso y asistencia (Fase 2): los tres roles marcan ingresos y ven seguimiento', () => {
    for (const role of [UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST]) {
      expect(can(role, 'access:read')).toBe(true);
      expect(can(role, 'access:checkin')).toBe(true);
      expect(can(role, 'attendance:read')).toBe(true);
    }
  });

  it('Reportes (Fase 3): recepción ve los básicos pero no los financieros ni exporta', () => {
    // Los tres roles ven el dashboard y los reportes operativos.
    for (const role of [UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST]) {
      expect(can(role, 'report:read')).toBe(true);
    }
    // Financieros (ingresos/caja) y exportación: solo owner/admin (producto §6).
    expect(can(UserRole.OWNER, 'report:financial')).toBe(true);
    expect(can(UserRole.ADMIN, 'report:financial')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'report:financial')).toBe(false);
    expect(can(UserRole.OWNER, 'report:export')).toBe(true);
    expect(can(UserRole.ADMIN, 'report:export')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'report:export')).toBe(false);
  });

  it('Comunicación y settings (Fase 3): todos contactan; solo owner edita settings', () => {
    // Lista de contacto / seguimiento: los tres roles.
    for (const role of [UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST]) {
      expect(can(role, 'communication:read')).toBe(true);
    }
    // Lectura de settings de mensajería: owner/admin, no recepción.
    expect(can(UserRole.OWNER, 'settings:read')).toBe(true);
    expect(can(UserRole.ADMIN, 'settings:read')).toBe(true);
    expect(can(UserRole.RECEPTIONIST, 'settings:read')).toBe(false);
    // Edición de settings (credenciales de WhatsApp): solo owner.
    expect(can(UserRole.OWNER, 'settings:update')).toBe(true);
    expect(can(UserRole.ADMIN, 'settings:update')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'settings:update')).toBe(false);
  });

  it('Inventario (Fase 4): los tres ven y venden; owner/admin gestionan; solo owner elimina', () => {
    // Ver catálogo y vender en caja: los tres roles (recepción cobra productos).
    for (const role of [UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTIONIST]) {
      expect(can(role, 'product:read')).toBe(true);
      expect(can(role, 'product:sell')).toBe(true);
    }
    // Gestión del catálogo (crear/editar): owner y admin, no recepción.
    for (const action of ['product:create', 'product:update'] as const) {
      expect(can(UserRole.OWNER, action)).toBe(true);
      expect(can(UserRole.ADMIN, action)).toBe(true);
      expect(can(UserRole.RECEPTIONIST, action)).toBe(false);
    }
    // Eliminar (desactivar) producto: solo owner (eliminar datos = sensible).
    expect(can(UserRole.OWNER, 'product:delete')).toBe(true);
    expect(can(UserRole.ADMIN, 'product:delete')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'product:delete')).toBe(false);
  });

  it('Facturación (Fase 4): owner/admin ven boletas; recepción no; config solo owner', () => {
    // Ver boletas emitidas y reintentar fallidas: owner y admin.
    for (const action of ['billing:read', 'billing:retry'] as const) {
      expect(can(UserRole.OWNER, action)).toBe(true);
      expect(can(UserRole.ADMIN, action)).toBe(true);
      expect(can(UserRole.RECEPTIONIST, action)).toBe(false);
    }
    // La config del OSE y la activación de módulos reutilizan settings:update (owner).
    expect(can(UserRole.OWNER, 'settings:update')).toBe(true);
    expect(can(UserRole.ADMIN, 'settings:update')).toBe(false);
  });
});
