import type { QueryClient } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import { getQueryKey } from '@trpc/react-query';
import { trpc } from '@/lib/trpc';
import type { AuthState, SessionUser } from './auth-types';

/** Query key del `whoami` en el cache de React Query (la que usa `useQuery`/`setData`). */
export const whoamiQueryKey = () => getQueryKey(trpc.users.whoami, undefined, 'query');

/**
 * Deriva el estado de sesión leyendo `whoami` directamente del cache de React
 * Query. Es síncrona y no depende del ciclo de render, por eso la usan los
 * `beforeLoad` del router (que no son componentes). El gate de carga inicial en
 * `app.tsx` garantiza que la primera consulta ya resolvió cuando corren los
 * guards, así que aquí basta con autenticado / no autenticado.
 */
export function readAuthState(queryClient: QueryClient): AuthState {
  const user = queryClient.getQueryData<SessionUser>(whoamiQueryKey()) ?? null;
  return user
    ? { status: 'authenticated', user, isAuthenticated: true }
    : { status: 'unauthenticated', user: null, isAuthenticated: false };
}

/**
 * Deriva el estado de sesión desde `users.whoami` (React Query es la fuente de
 * verdad; el token vive en una cookie httpOnly, nunca en JS). Mientras no se
 * haya resuelto la primera consulta, el estado es `pending`.
 */
export function useAuthState(): AuthState {
  const whoami = trpc.users.whoami.useQuery(undefined, {
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  if (!whoami.isFetched) {
    return { status: 'pending', user: null, isAuthenticated: false };
  }
  if (whoami.data) {
    return { status: 'authenticated', user: whoami.data, isAuthenticated: true };
  }
  return { status: 'unauthenticated', user: null, isAuthenticated: false };
}

/**
 * Mutación de login. El login devuelve el usuario, así que lo escribimos
 * directamente en la caché de `whoami`: la sesión queda activa de inmediato,
 * sin esperar un refetch (evita carreras con los guards de ruta).
 */
export function useLogin() {
  const utils = trpc.useUtils();
  return trpc.auth.login.useMutation({
    onSuccess: (data) => {
      utils.users.whoami.setData(undefined, data.user);
    },
  });
}

/**
 * Mutación de logout. Limpia `whoami` del cache en `onSettled` (pase lo que
 * pase): aunque el backend falle, la sesión se cierra en el cliente y el usuario
 * no queda atrapado. No se usa `setData(undefined)` porque React Query ignora un
 * valor `undefined`; `removeQueries` la purga de inmediato, sin refetch.
 */
export function useLogout() {
  const queryClient = useQueryClient();
  return trpc.auth.logout.useMutation({
    onSettled: () => {
      queryClient.removeQueries({ queryKey: whoamiQueryKey(), exact: true });
    },
  });
}
