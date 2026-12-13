import { Link } from '@tanstack/react-router';
import type { Action } from '@crm-gym/shared';
import {
  BarChart3,
  ClipboardList,
  CreditCard,
  Dumbbell,
  ScanLine,
  UserCheck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';

interface QuickLink {
  to: string;
  label: string;
  description: string;
  icon: typeof Users;
  action?: Action;
}

const QUICK_LINKS: readonly QuickLink[] = [
  {
    to: '/clients',
    label: 'Clientes',
    description: 'Registrar y buscar clientes, ver su membresía.',
    icon: Users,
    action: 'client:read',
  },
  {
    to: '/memberships',
    label: 'Membresías',
    description: 'Activas, por vencer y vencidas de un vistazo.',
    icon: Dumbbell,
    action: 'membership:read',
  },
  {
    to: '/checkin',
    label: 'Ingreso',
    description: 'Valida la vigencia y registra la asistencia.',
    icon: ScanLine,
    action: 'access:checkin',
  },
  {
    to: '/cash',
    label: 'Caja',
    description: 'Abre el turno, cobra, registra egresos y cierra.',
    icon: Wallet,
    action: 'cash:read',
  },
  {
    to: '/follow-up',
    label: 'Seguimiento',
    description: 'Por vencer, morosos y riesgo de abandono.',
    icon: UserCheck,
    action: 'attendance:read',
  },
  {
    to: '/attendance',
    label: 'Estadísticas',
    description: 'Horas pico y frecuencia de ingreso.',
    icon: BarChart3,
    action: 'attendance:read',
  },
  {
    to: '/plans',
    label: 'Planes',
    description: 'Configura el catálogo de planes y precios.',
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
  const { data: user } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });

  const links = QUICK_LINKS.filter((link) => !link.action || can(link.action));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {user ? `Hola, ${user.firstName}` : 'Inicio'}
        </h1>
        <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
          Bienvenido al panel de tu gimnasio. Elige por dónde empezar.
        </p>
      </div>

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
                  <p className="text-sm text-[var(--color-muted-foreground)]">{link.description}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
