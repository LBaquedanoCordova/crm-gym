import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { TEAM_MANAGER_ROLES } from '@crm-gym/shared';
import type { RouterContext } from '@/features/auth/auth-types';
import { queryClient } from '@/lib/query-client';
import { readAuthState } from '@/features/auth/use-auth';
import { LoginPage } from '@/features/auth/login-page';
import { AppShell } from '@/features/shell/app-shell';
import { HomePage } from '@/features/home/home-page';
import { TeamPage } from '@/features/team/team-page';

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 p-4 text-center">
      <h1 className="text-xl font-semibold">Página no encontrada</h1>
      <Link to="/" className="text-sm underline">
        Volver al inicio
      </Link>
    </div>
  );
}

function RouteError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : 'Error inesperado.';
  return (
    <div
      role="alert"
      className="flex min-h-screen flex-col items-center justify-center gap-2 p-4 text-center"
    >
      <h1 className="text-xl font-semibold">Algo salió mal</h1>
      <p className="text-sm text-[var(--color-muted-foreground)]">{message}</p>
    </div>
  );
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => <Outlet />,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: ({ context, search }) => {
    if (readAuthState(context.queryClient).isAuthenticated) {
      throw redirect({ to: search.redirect ?? '/' });
    }
  },
  component: LoginPage,
});

// Layout sin ruta (`id`): exige sesión. Sus hijos heredan el guard.
const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_authed',
  beforeLoad: ({ context, location }) => {
    if (!readAuthState(context.queryClient).isAuthenticated) {
      throw redirect({ to: '/login', search: { redirect: location.href } });
    }
  },
  component: AppShell,
});

const homeRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/',
  component: HomePage,
});

// Requiere rol OWNER/ADMIN. El acceso directo por URL sin rol se bloquea aquí.
const teamRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/team',
  beforeLoad: ({ context }) => {
    const role = readAuthState(context.queryClient).user?.role;
    if (!role || !TEAM_MANAGER_ROLES.includes(role)) {
      throw redirect({ to: '/' });
    }
  },
  component: TeamPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  authedRoute.addChildren([homeRoute, teamRoute]),
]);

// El `queryClient` singleton (ver `@/lib/query-client`) es el contexto base del
// router: los `beforeLoad` lo tienen disponible desde el primer load, sin inyección
// tardía. Patrón oficial de TanStack Router + React Query.
export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  defaultNotFoundComponent: NotFound,
  defaultErrorComponent: ({ error }) => <RouteError error={error} />,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
