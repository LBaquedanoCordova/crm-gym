import { can, type Action } from '@crm-gym/shared';
import { trpc } from '@/lib/trpc';

/**
 * Devuelve un predicado `can(action)` ligado al rol de la sesión actual, usando
 * la MISMA matriz RBAC que el backend (`@crm-gym/shared`). El guard es UX: el
 * servidor revalida cada acción. Fuente única de verdad, sin duplicar reglas.
 */
export function useCan(): (action: Action) => boolean {
  const { data: user } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });
  return (action: Action) => (user ? can(user.role, action) : false);
}
