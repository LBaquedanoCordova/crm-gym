import { Link } from '@tanstack/react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Action } from '@crm-gym/shared';
import type { OptionalModule } from '@crm-gym/shared';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  ClipboardList,
  CreditCard,
  Dumbbell,
  MessageCircle,
  Package,
  ScanLine,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import { useActiveModules } from '@/features/platform/use-active-modules';

interface QuickLink {
  to: string;
  label: string;
  description: string;
  icon: typeof Users;
  action?: Action;
  module?: OptionalModule;
}

const QUICK_LINKS: readonly QuickLink[] = [
  {
    to: '/clients',
    label: 'Clientes',
    description: 'Registrar y buscar clientes.',
    icon: Users,
    action: 'client:read',
  },
  {
    to: '/memberships',
    label: 'Membresías',
    description: 'Activas, por vencer y vencidas.',
    icon: Dumbbell,
    action: 'membership:read',
  },
  {
    to: '/checkin',
    label: 'Ingreso',
    description: 'Valida vigencia y registra asistencia.',
    icon: ScanLine,
    action: 'access:checkin',
  },
  {
    to: '/cash',
    label: 'Caja',
    description: 'Abre turno, cobra y cierra.',
    icon: Wallet,
    action: 'cash:read',
  },
  {
    to: '/inventory',
    label: 'Inventario',
    description: 'Productos, stock y ventas en caja.',
    icon: Package,
    action: 'product:read',
    module: 'inventory',
  },
  {
    to: '/communication',
    label: 'Comunicación',
    description: 'Contacto por WhatsApp y envíos.',
    icon: MessageCircle,
    action: 'communication:read',
  },
  {
    to: '/reports',
    label: 'Reportes',
    description: 'Ingresos, clientes, caja y más.',
    icon: BarChart3,
    action: 'report:read',
  },
  {
    to: '/follow-up',
    label: 'Seguimiento',
    description: 'Por vencer, morosos y riesgo.',
    icon: UserCheck,
    action: 'attendance:read',
  },
  {
    to: '/plans',
    label: 'Planes',
    description: 'Catálogo de planes y precios.',
    icon: CreditCard,
    action: 'plan:create',
  },
  {
    to: '/users',
    label: 'Usuarios',
    description: 'Gestiona el equipo y sus roles.',
    icon: UserCog,
    action: 'user:read',
  },
  {
    to: '/audit',
    label: 'Auditoría',
    description: 'Revisa la actividad del sistema.',
    icon: ClipboardList,
    action: 'audit:read',
  },
];

export function HomePage() {
  const can = useCan();
  const { modules } = useActiveModules();
  const { data: user } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });
  const { data: dashboard, isLoading } = trpc.reports.dashboard.useQuery();

  const links = QUICK_LINKS.filter(
    (link) => (!link.action || can(link.action)) && (!link.module || modules[link.module]),
  );
  const occupancy = (dashboard?.occupancyByHour ?? []).map((row) => ({
    label: `${String(row.hour).padStart(2, '0')}h`,
    count: row.count,
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {user ? `Hola, ${user.firstName}` : 'Inicio'}
        </h1>
        <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
          Resumen de hoy en tu gimnasio.
        </p>
      </div>

      {isLoading || !dashboard ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {dashboard.revenueToday !== null && (
            <KpiTile
              label="Ingresos de hoy"
              value={formatCurrency(dashboard.revenueToday)}
              icon={TrendingUp}
            />
          )}
          {dashboard.revenueMonth !== null && (
            <KpiTile
              label="Ingresos del mes"
              value={formatCurrency(dashboard.revenueMonth)}
              icon={Wallet}
            />
          )}
          {dashboard.productRevenueToday !== null && (
            <KpiTile
              label="Ventas de productos (hoy)"
              value={formatCurrency(dashboard.productRevenueToday)}
              icon={ShoppingBag}
            />
          )}
          <KpiTile label="Clientes activos" value={String(dashboard.activeClients)} icon={Users} />
          <KpiTile
            label="Asistencias de hoy"
            value={String(dashboard.attendancesToday)}
            icon={ScanLine}
          />
          <KpiTile
            label="Por vencer"
            value={String(dashboard.upcomingExpirations)}
            icon={CalendarClock}
          />
          <KpiTile label="Morosos" value={String(dashboard.overdueCount)} icon={AlertTriangle} />
          <KpiTile
            label="Altas del mes"
            value={String(dashboard.newClientsMonth)}
            icon={UserCheck}
          />
          <KpiTile label="Caja" value={dashboard.cashOpen ? 'Abierta' : 'Cerrada'} icon={Wallet} />
        </div>
      )}

      {dashboard && dashboard.attendancesToday > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ocupación de hoy por hora</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={occupancy} margin={{ top: 8, right: 8, bottom: 8, left: -16 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--color-border)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    interval={1}
                    stroke="var(--color-muted-foreground)"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11 }}
                    stroke="var(--color-muted-foreground)"
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--color-muted)' }}
                    contentStyle={{
                      background: 'var(--color-card)',
                      border: '1px solid var(--color-border)',
                      borderRadius: '0.5rem',
                      fontSize: '0.8125rem',
                    }}
                    formatter={(value: number) => [`${value}`, 'Asistencias']}
                  />
                  <Bar dataKey="count" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
          Accesos rápidos
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <Link key={link.to} to={link.to} className="group">
                <Card className="h-full transition-colors group-hover:border-[var(--color-primary)]">
                  <CardHeader>
                    <span className="flex h-10 w-10 items-center justify-center rounded-md bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <CardTitle className="text-base">{link.label}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-[var(--color-muted-foreground)]">
                      {link.description}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function KpiTile({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Users;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
            {label}
          </p>
          <p className="mt-0.5 truncate text-xl font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
