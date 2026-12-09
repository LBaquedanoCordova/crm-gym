import type { QueryClient } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@crm-gym/api';

/** Salidas del router inferidas: una sola fuente de verdad de tipos con el backend. */
export type RouterOutputs = inferRouterOutputs<AppRouter>;

/** Usuario de la sesión, tal como lo expone `users.whoami`. */
export type SessionUser = RouterOutputs['users']['whoami'];

/** Roles del dominio (derivados del usuario, no duplicados). */
export type Role = SessionUser['role'];

export interface AuthState {
  status: 'pending' | 'authenticated' | 'unauthenticated';
  user: SessionUser | null;
  isAuthenticated: boolean;
}

/**
 * Contexto que viaja por el router de TanStack. Lleva el `queryClient` para que
 * los `beforeLoad` deriven la sesión del cache de React Query (fuente única de
 * verdad, síncrona) y no de un snapshot de render: así no hay carrera entre el
 * login y la re-evaluación de los guards.
 */
export interface RouterContext {
  queryClient: QueryClient;
}
