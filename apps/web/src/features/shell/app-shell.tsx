import { useState } from 'react';
import { Link, Outlet, useNavigate } from '@tanstack/react-router';
import type { Action, OptionalModule } from '@crm-gym/shared';
import {
  BarChart3,
  ClipboardList,
  CreditCard,
  Dumbbell,
  FileBarChart,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  ScanLine,
  Settings,
  Users,
  UserCheck,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ThemeToggle } from '@/features/theme/theme-toggle';
import { trpc } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { roleLabel } from '@crm-gym/shared';
import { useCan } from '../auth/use-can';
import { useLogout } from '../auth/use-auth';
import { useActiveModules } from '../platform/use-active-modules';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** Acción RBAC requerida; si falta, visible para toda sesión. */
  action?: Action;
  /** Módulo opcional requerido (Fase 4); si está desactivado, no aparece. */
  module?: OptionalModule;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Inicio', icon: LayoutDashboard },
  { to: '/clients', label: 'Clientes', icon: Users, action: 'client:read' },
  { to: '/plans', label: 'Planes', icon: CreditCard, action: 'plan:create' },
  { to: '/memberships', label: 'Membresías', icon: Dumbbell, action: 'membership:read' },
  { to: '/checkin', label: 'Ingreso', icon: ScanLine, action: 'access:checkin' },
  { to: '/cash', label: 'Caja', icon: Wallet, action: 'cash:read' },
  {
    to: '/inventory',
    label: 'Inventario',
    icon: Package,
    action: 'product:read',
    module: 'inventory',
  },
  {
    to: '/billing',
    label: 'Facturación',
    icon: FileText,
    action: 'billing:read',
    module: 'billing',
  },
  { to: '/follow-up', label: 'Seguimiento', icon: UserCheck, action: 'attendance:read' },
  { to: '/attendance', label: 'Estadísticas', icon: BarChart3, action: 'attendance:read' },
  {
    to: '/communication',
    label: 'Comunicación',
    icon: MessageCircle,
    action: 'communication:read',
  },
  { to: '/reports', label: 'Reportes', icon: FileBarChart, action: 'report:read' },
  { to: '/users', label: 'Usuarios', icon: UserCog, action: 'user:read' },
  { to: '/audit', label: 'Auditoría', icon: ClipboardList, action: 'audit:read' },
  { to: '/settings', label: 'Configuración', icon: Settings, action: 'settings:update' },
];

/** Layout de las pantallas autenticadas: sidebar navy + header, responsive. */
export function AppShell() {
  const navigate = useNavigate();
  const logout = useLogout();
  const can = useCan();
  const { modules } = useActiveModules();
  const [mobileOpen, setMobileOpen] = useState(false);
  // El guard _authed garantiza sesión; whoami ya está en caché.
  const { data: user } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });

  const visibleItems = NAV_ITEMS.filter(
    (item) => (!item.action || can(item.action)) && (!item.module || modules[item.module]),
  );

  const onLogout = () => {
    logout.mutate(undefined, { onSettled: () => void navigate({ to: '/login' }) });
  };

  const initials = user
    ? `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()
    : '';

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr]">
      {/* Overlay móvil */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[var(--color-sidebar)] text-[var(--color-sidebar-foreground)] transition-transform lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between px-6">
          <Link
            to="/"
            className="flex items-center gap-2 font-semibold"
            onClick={() => setMobileOpen(false)}
          >
            <Dumbbell className="h-5 w-5 text-[var(--color-primary)]" aria-hidden />
            CRM Gimnasios
          </Link>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                activeOptions={{ exact: item.to === '/' }}
                className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-[var(--color-sidebar-muted)] transition-colors hover:bg-[var(--color-sidebar-accent)] hover:text-[var(--color-sidebar-foreground)] [&.active]:bg-[var(--color-primary)] [&.active]:text-[var(--color-primary-foreground)]"
              >
                <Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Columna de contenido */}
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-card)] px-4 lg:px-6">
          <button
            type="button"
            aria-label="Abrir menú"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
          <div className="flex flex-1 items-center justify-end gap-2">
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[var(--color-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-primary)] text-xs font-semibold text-[var(--color-primary-foreground)]">
                    {initials}
                  </span>
                  <span className="hidden sm:block">
                    {user?.firstName} {user?.lastName}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>
                  <div className="flex flex-col">
                    <span>
                      {user?.firstName} {user?.lastName}
                    </span>
                    <span className="text-xs font-normal text-[var(--color-muted-foreground)]">
                      {user ? roleLabel(user.role) : ''}
                    </span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={onLogout}>
                  <LogOut className="h-4 w-4" aria-hidden />
                  {logout.isPending ? 'Saliendo…' : 'Cerrar sesión'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
