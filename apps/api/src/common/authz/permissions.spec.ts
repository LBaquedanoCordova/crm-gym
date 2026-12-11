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
});
