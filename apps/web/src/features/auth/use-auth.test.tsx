import { QueryClient } from '@tanstack/react-query';
import { TEAM_MANAGER_ROLES } from '@crm-gym/shared';
import { readAuthState, whoamiQueryKey } from './use-auth';
import type { SessionUser } from './auth-types';

describe('readAuthState (fuente de los guards de ruta)', () => {
  it('sin whoami en cache → no autenticado', () => {
    const qc = new QueryClient();
    const state = readAuthState(qc);
    expect(state.isAuthenticated).toBe(false);
    expect(state.user).toBeNull();
  });

  it('con whoami en cache → autenticado y expone el rol', () => {
    const qc = new QueryClient();
    qc.setQueryData(whoamiQueryKey(), { id: 'u1', role: 'OWNER' } as SessionUser);
    const state = readAuthState(qc);
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.role).toBe('OWNER');
  });
});

describe('TEAM_MANAGER_ROLES (guard de /team)', () => {
  it('OWNER y ADMIN gestionan el equipo; RECEPTIONIST no', () => {
    expect(TEAM_MANAGER_ROLES.includes('OWNER')).toBe(true);
    expect(TEAM_MANAGER_ROLES.includes('ADMIN')).toBe(true);
    expect((TEAM_MANAGER_ROLES as readonly string[]).includes('RECEPTIONIST')).toBe(false);
  });
});
