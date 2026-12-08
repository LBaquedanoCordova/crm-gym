import { UserRole } from '../../prisma/client.js';
import { can } from './permissions.js';

describe('Matriz RBAC (can)', () => {
  it('OWNER puede gestionar usuarios por completo', () => {
    expect(can(UserRole.OWNER, 'user:read')).toBe(true);
    expect(can(UserRole.OWNER, 'user:create')).toBe(true);
    expect(can(UserRole.OWNER, 'user:update')).toBe(true);
    expect(can(UserRole.OWNER, 'user:delete')).toBe(true);
  });

  it('ADMIN gestiona usuarios pero no los elimina', () => {
    expect(can(UserRole.ADMIN, 'user:read')).toBe(true);
    expect(can(UserRole.ADMIN, 'user:create')).toBe(true);
    expect(can(UserRole.ADMIN, 'user:update')).toBe(true);
    expect(can(UserRole.ADMIN, 'user:delete')).toBe(false);
  });

  it('RECEPTIONIST no gestiona usuarios internos', () => {
    expect(can(UserRole.RECEPTIONIST, 'user:read')).toBe(false);
    expect(can(UserRole.RECEPTIONIST, 'user:create')).toBe(false);
  });
});
