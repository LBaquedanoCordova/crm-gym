import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { documentTypeLabel } from '@crm-gym/shared';
import { Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { StateBadge } from '@/features/memberships/state-badge';
import { ClientForm } from './client-form';
import { useCan } from '@/features/auth/use-can';
import { useDebounce } from '@/lib/use-debounce';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/features/auth/auth-types';

type ClientListItem = RouterOutputs['clients']['list']['items'][number];

export function ClientsListPage() {
  const navigate = useNavigate();
  const can = useCan();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);
  const debouncedQuery = useDebounce(query, 300);
  const canSeeInactive = can('client:delete');

  const { data, isLoading, isError, error } = trpc.clients.list.useQuery({
    query: debouncedQuery || undefined,
    page,
    pageSize: 20,
    includeInactive: canSeeInactive && includeInactive,
  });

  const columns = useMemo<ColumnDef<ClientListItem, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Cliente',
        accessorFn: (row) => `${row.lastName}, ${row.firstName}`,
        cell: ({ row, getValue }) => (
          <span className="flex items-center gap-2">
            <span className="font-medium">{String(getValue())}</span>
            {!row.original.isActive && <Badge variant="muted">Inactivo</Badge>}
          </span>
        ),
      },
      {
        id: 'document',
        header: 'Documento',
        cell: ({ row }) => (
          <span className="text-[var(--color-muted-foreground)]">
            {documentTypeLabel(row.original.documentType)} {row.original.documentNumber}
          </span>
        ),
      },
      {
        id: 'phone',
        header: 'Teléfono',
        enableSorting: false,
        accessorFn: (row) => row.phone ?? '—',
      },
      {
        id: 'membership',
        header: 'Membresía',
        cell: ({ row }) => <StateBadge state={row.original.currentMembership?.state ?? 'NONE'} />,
      },
    ],
    [],
  );

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title="Clientes"
        description="Busca, registra y gestiona a los clientes del gimnasio."
        actions={
          can('client:create') && (
            <Button onClick={() => setFormOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Nuevo cliente
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-muted-foreground)]"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre o documento…"
            aria-label="Buscar clientes"
            className="pl-9"
          />
        </div>
        {canSeeInactive && (
          <label className="flex items-center gap-2 text-sm text-[var(--color-muted-foreground)]">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(event) => {
                setIncludeInactive(event.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-[var(--color-input)]"
            />
            Mostrar inactivos
          </label>
        )}
      </div>

      {isError ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      ) : (
        <>
          <DataTable
            columns={columns}
            data={data?.items ?? []}
            caption="Lista de clientes"
            isLoading={isLoading}
            emptyMessage="No se encontraron clientes."
            getRowLabel={(row) => `Ver ficha de ${row.firstName} ${row.lastName}`}
            onRowClick={(row) =>
              navigate({ to: '/clients/$clientCode', params: { clientCode: row.code } })
            }
          />
          {data && data.total > data.pageSize && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-[var(--color-muted-foreground)]">
                Página {data.page} de {totalPages} · {data.total} clientes
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ClientForm open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
