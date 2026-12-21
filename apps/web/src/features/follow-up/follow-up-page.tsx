import { Link } from '@tanstack/react-router';
import { AlertTriangle, CalendarClock, UserX } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/features/auth/auth-types';

type FollowUp = RouterOutputs['access']['followUp'];
type FollowUpItem = FollowUp['upcoming'][number];

export function FollowUpPage() {
  const { data, isLoading } = trpc.access.followUp.useQuery();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Seguimiento"
        description="Clientes por vencer, morosos y en riesgo de abandono."
      />
      {isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <FollowUpList
            title="Por vencer"
            description="Membresías que vencen pronto."
            icon={CalendarClock}
            items={data.upcoming}
          />
          <FollowUpList
            title="Morosos"
            description="Vencidas o en período de gracia."
            icon={AlertTriangle}
            items={data.overdue}
          />
          <FollowUpList
            title="Riesgo de abandono"
            description="Sin asistir hace varios días."
            icon={UserX}
            items={data.atRisk}
            showDaysSinceLast
          />
        </div>
      )}
    </div>
  );
}

function FollowUpList({
  title,
  description,
  icon: Icon,
  items,
  showDaysSinceLast,
}: {
  title: string;
  description: string;
  icon: typeof CalendarClock;
  items: FollowUpItem[];
  showDaysSinceLast?: boolean;
}) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-4 w-4" aria-hidden />
          {title}
          <span className="ml-auto rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-xs font-normal">
            {items.length}
          </span>
        </CardTitle>
        <p className="text-sm text-[var(--color-muted-foreground)]">{description}</p>
      </CardHeader>
      <CardContent className="flex-1">
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-muted-foreground)]">
            No hay clientes en esta lista.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--color-border)]">
            {items.map((item) => (
              <li key={item.membershipId} className="py-2">
                <Link
                  to="/clients/$clientCode"
                  params={{ clientCode: item.clientCode }}
                  className="flex flex-col gap-0.5 rounded-md px-2 py-1 hover:bg-[var(--color-muted)]"
                >
                  <span className="text-sm font-medium">{item.clientName}</span>
                  <span className="text-xs text-[var(--color-muted-foreground)]">
                    {item.planName} · vence {formatDate(item.endDate)}
                    {showDaysSinceLast && item.daysSinceLastAttendance != null
                      ? ` · ${item.daysSinceLastAttendance} días sin asistir`
                      : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
