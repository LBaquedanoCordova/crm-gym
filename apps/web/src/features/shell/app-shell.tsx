import { Link, Outlet, useNavigate } from '@tanstack/react-router';
import { TEAM_MANAGER_ROLES } from '@crm-gym/shared';
import { Button } from '@/components/ui/button';
import { trpc } from '@/lib/trpc';
import { useLogout } from '../auth/use-auth';

/** Layout de las pantallas autenticadas: cabecera con navegación por rol + logout. */
export function AppShell() {
  const navigate = useNavigate();
  const logout = useLogout();
  // El guard _authed garantiza sesión; whoami ya está en caché.
  const { data: user } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });

  const canManageTeam = !!user && TEAM_MANAGER_ROLES.includes(user.role);

  // `onSettled` (en useLogout) limpia la sesión del cliente pase lo que pase;
  // aquí solo navegamos al cerrar, sin dejar al usuario atrapado si el server falla.
  const onLogout = () => {
    logout.mutate(undefined, { onSettled: () => void navigate({ to: '/login' }) });
  };

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-[var(--color-border)] px-6 py-3">
        <nav className="flex items-center gap-4">
          <Link to="/" className="font-semibold">
            CRM Gimnasios
          </Link>
          <Link
            to="/"
            className="text-sm text-[var(--color-muted-foreground)] [&.active]:text-[var(--color-foreground)]"
          >
            Inicio
          </Link>
          {/* El enlace se oculta por rol; el acceso directo por URL lo bloquea el guard. */}
          {canManageTeam && (
            <Link
              to="/team"
              className="text-sm text-[var(--color-muted-foreground)] [&.active]:text-[var(--color-foreground)]"
            >
              Equipo
            </Link>
          )}
        </nav>
        <Button variant="outline" size="sm" onClick={onLogout} disabled={logout.isPending}>
          {logout.isPending ? 'Saliendo…' : 'Cerrar sesión'}
        </Button>
      </header>
      <main className="p-6">
        <Outlet />
      </main>
    </div>
  );
}
