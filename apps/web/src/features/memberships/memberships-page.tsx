import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import type { MembershipDerivedState } from '@crm-gym/shared';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StateBadge } from './state-badge';
import { formatDate } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/features/auth/auth-types';

type MembershipItem = RouterOutputs['memberships']['list'][number];

type Filter = 'ALL' | 'ACTIVE' | 'UPCOMING' | 'EXPIRED';

const FILTERS: { value: Filter; label: string; states: MembershipDerivedState[] }[] = [
  { value: 'ALL', label: 'Todas', states: [] },
  { value: 'ACTIVE', label: 'Activas', states: ['ACTIVE', 'FROZEN'] },
  { value: 'UPCOMING', label: 'Por vencer', states: ['UPCOMING'] },
  { value: 'EXPIRED', label: 'Vencidas', states: ['GRACE', 'EXPIRED'] },
];

export function MembershipsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>('ALL');
  const { data, isLoading, isError, error } = trpc.memberships.list.useQuery();

  const filtered = useMemo(() => {
    const def = FILTERS.find((f) => f.value === filter)!;
    if (def.states.length === 0) return data ?? [];
    return (data ?? []).filter((item) => def.states.includes(item.state));
  }, [data, filter]);

  const columns = useMemo<ColumnDef<MembershipItem, unknown>[]>(
    () => [
      { accessorKey: 'clientName', header: 'Cliente' },
      { accessorKey: 'documentNumber', header: 'Documento', enableSorting: false },
      { accessorKey: 'planName', header: 'Plan' },
      {
        accessorKey: 'endDate',
        header: 'Vence',
        cell: (info) => formatDate(info.getValue() as string | Date),
      },
      {
        accessorKey: 'state',
        header: 'Estado',
        cell: (info) => <StateBadge state={info.getValue() as MembershipDerivedState} />,
      },
    ],
    [],
  );

  return (
    <div>
      <PageHeader
        title="Membresías"
        description="Membresías vigentes con su estado al día de hoy."
      />

      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)} className="mb-4">
        <TabsList>
          {FILTERS.map((f) => (
            <TabsTrigger key={f.value} value={f.value}>
              {f.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {isError ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          caption="Lista de membresías"
          isLoading={isLoading}
          emptyMessage="No hay membresías en este estado."
          getRowLabel={(row) => `Ver ficha de ${row.clientName}`}
          onRowClick={(row) =>
            navigate({ to: '/clients/$clientCode', params: { clientCode: row.clientCode } })
          }
        />
      )}
    </div>
  );
}
