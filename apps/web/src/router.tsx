import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import type { RouterContext } from '@/features/auth/auth-types';
import { readAuthState } from '@/features/auth/use-auth';
import { LoginPage } from '@/features/auth/login-page';
import { AppShell } from '@/features/shell/app-shell';
import { HomePage } from '@/features/home/home-page';
import { TeamPage } from '@/features/team/team-page';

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
    if (role !== 'OWNER' && role !== 'ADMIN') {
      throw redirect({ to: '/' });
    }
  },
  component: TeamPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  authedRoute.addChildren([homeRoute, teamRoute]),
]);

// El `queryClient` real se inyecta en runtime vía `<RouterProvider context>`
// (se crea en `app.tsx`). Patrón oficial de TanStack Router + React Query.
const defaultContext = { queryClient: undefined! } as RouterContext;

export const router = createRouter({
  routeTree,
  context: defaultContext,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
