import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { getQueryKey } from '@trpc/react-query';
import { can, type Action, type ActiveModules, type OptionalModule } from '@crm-gym/shared';
import type { RouterContext } from '@/features/auth/auth-types';
import { queryClient } from '@/lib/query-client';
import { trpc } from '@/lib/trpc';
import { readAuthState } from '@/features/auth/use-auth';
import { LoginPage } from '@/features/auth/login-page';
import { AppShell } from '@/features/shell/app-shell';
import { HomePage } from '@/features/home/home-page';
import { ClientsListPage } from '@/features/clients/clients-list-page';
import { ClientDetailPage } from '@/features/clients/client-detail-page';
import { PlansPage } from '@/features/memberships/plans-page';
import { MembershipsPage } from '@/features/memberships/memberships-page';
import { UsersPage } from '@/features/users/users-page';
import { AuditLogPage } from '@/features/audit/audit-log-page';
import { CashPage } from '@/features/cash/cash-page';
import { CheckinPage } from '@/features/access/checkin-page';
import { AttendanceStatsPage } from '@/features/access/attendance-stats';
import { FollowUpPage } from '@/features/follow-up/follow-up-page';
import { ReportsPage } from '@/features/reports/reports-page';
import { CommunicationPage } from '@/features/communication/communication-page';
import { InventoryPage } from '@/features/inventory/inventory-page';
import { BillingPage } from '@/features/billing/billing-page';
import { SettingsPage } from '@/features/settings/settings-page';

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

/**
 * Guard de ruta por acción RBAC. El acceso directo por URL sin permiso se bloquea
 * aquí (UX); el servidor revalida cada acción con la misma matriz `can`.
 */
function requireAction(action: Action) {
  return ({ context }: { context: RouterContext }) => {
    const role = readAuthState(context.queryClient).user?.role;
    if (!role || !can(role, action)) {
      throw redirect({ to: '/' });
    }
  };
}

/**
 * Guard de ruta combinado por acción RBAC y/o módulo opcional (Fase 4). El estado de
 * módulos se lee del cache de React Query (lo precarga el nav); si aún no está (carga
 * directa por URL), se permite y el servidor revalida con PRECONDITION_FAILED. Un
 * módulo desactivado no debe aparecer en la UI, y el acceso directo redirige al inicio.
 */
function requireAccess({ action, module }: { action?: Action; module?: OptionalModule }) {
  return ({ context }: { context: RouterContext }) => {
    const role = readAuthState(context.queryClient).user?.role;
    if (action && (!role || !can(role, action))) {
      throw redirect({ to: '/' });
    }
    if (module) {
      const key = getQueryKey(trpc.platform.modules.active, undefined, 'query');
      const modules = context.queryClient.getQueryData<ActiveModules>(key);
      if (modules && !modules[module]) {
        throw redirect({ to: '/' });
      }
    }
  };
}

const homeRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/',
  component: HomePage,
});

const clientsRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/clients',
  beforeLoad: requireAction('client:read'),
  component: ClientsListPage,
});

const clientDetailRoute = createRoute({
  getParentRoute: () => authedRoute,
  // URL amigable por código corto de negocio (p. ej. /clients/C-0001).
  path: '/clients/$clientCode',
  beforeLoad: requireAction('client:read'),
  component: ClientDetailPage,
});

const plansRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/plans',
  beforeLoad: requireAction('plan:create'),
  component: PlansPage,
});

const membershipsRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/memberships',
  beforeLoad: requireAction('membership:read'),
  component: MembershipsPage,
});

const usersRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/users',
  beforeLoad: requireAction('user:read'),
  component: UsersPage,
});

const auditRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/audit',
  beforeLoad: requireAction('audit:read'),
  component: AuditLogPage,
});

const cashRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/cash',
  beforeLoad: requireAction('cash:read'),
  component: CashPage,
});

const checkinRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/checkin',
  beforeLoad: requireAction('access:checkin'),
  component: CheckinPage,
});

const followUpRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/follow-up',
  beforeLoad: requireAction('attendance:read'),
  component: FollowUpPage,
});

const attendanceRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/attendance',
  beforeLoad: requireAction('attendance:read'),
  component: AttendanceStatsPage,
});

const reportsRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/reports',
  beforeLoad: requireAction('report:read'),
  component: ReportsPage,
});

const communicationRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/communication',
  beforeLoad: requireAction('communication:read'),
  component: CommunicationPage,
});

const inventoryRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/inventory',
  beforeLoad: requireAccess({ action: 'product:read', module: 'inventory' }),
  component: InventoryPage,
});

const billingRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/billing',
  beforeLoad: requireAccess({ action: 'billing:read', module: 'billing' }),
  component: BillingPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: '/settings',
  beforeLoad: requireAction('settings:update'),
  component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  authedRoute.addChildren([
    homeRoute,
    clientsRoute,
    clientDetailRoute,
    plansRoute,
    membershipsRoute,
    usersRoute,
    auditRoute,
    cashRoute,
    checkinRoute,
    followUpRoute,
    attendanceRoute,
    reportsRoute,
    communicationRoute,
    inventoryRoute,
    billingRoute,
    settingsRoute,
  ]),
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
