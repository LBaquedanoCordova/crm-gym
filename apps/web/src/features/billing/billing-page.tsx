import type { ColumnDef } from '@tanstack/react-table';
import { INVOICE_STATUS_LABELS, type InvoiceStatus } from '@crm-gym/shared';
import { RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { toast } from '@/components/ui/toaster';
import type { RouterOutputs } from '@/features/auth/auth-types';

type Invoice = RouterOutputs['billing']['invoices']['list'][number];

const STATUS_VARIANT: Record<InvoiceStatus, 'success' | 'warning' | 'danger' | 'muted'> = {
  ISSUED: 'success',
  PENDING: 'warning',
  FAILED: 'danger',
  VOIDED: 'muted',
};

export function BillingPage() {
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.billing.invoices.list.useQuery({});
  // Carga directa por URL con Facturación apagada: el servidor responde
  // PRECONDITION_FAILED. Se muestra un aviso claro en vez de una tabla vacía confusa.
  const moduleOff = error?.data?.code === 'PRECONDITION_FAILED';

  const retry = trpc.billing.invoices.retry.useMutation({
    onSuccess: async () => {
      await utils.billing.invoices.list.invalidate();
      toast.success('Boleta reencolada para emisión.');
    },
    onError: (error) => toast.error(error.message),
  });

  const columns: ColumnDef<Invoice>[] = [
    {
      accessorKey: 'createdAt',
      header: 'Fecha',
      cell: (c) => formatDateTime(c.row.original.createdAt),
    },
    {
      accessorKey: 'fullNumber',
      header: 'Serie-Número',
      cell: (c) => c.row.original.fullNumber ?? '—',
    },
    {
      accessorKey: 'clientName',
      header: 'Cliente',
      cell: (c) => c.row.original.clientName ?? '—',
    },
    {
      accessorKey: 'total',
      header: 'Total',
      cell: (c) => formatCurrency(c.row.original.total),
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: (c) => (
        <span className="flex flex-col gap-1">
          <Badge variant={STATUS_VARIANT[c.row.original.status]}>
            {INVOICE_STATUS_LABELS[c.row.original.status]}
          </Badge>
          {c.row.original.error && (
            <span className="text-xs text-[var(--color-muted-foreground)]">
              {c.row.original.error}
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.status === 'FAILED' ? (
          <Button
            variant="outline"
            size="sm"
            disabled={retry.isPending}
            onClick={() => retry.mutate({ id: row.original.id })}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Reintentar
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Facturación"
        description="Boletas electrónicas emitidas y su estado. La emisión es automática; una fallida puede reintentarse."
      />
      {moduleOff ? (
        <p
          role="alert"
          className="rounded-md border border-[var(--color-border)] p-6 text-center text-sm text-[var(--color-muted-foreground)]"
        >
          El módulo Facturación no está activo para este negocio. Actívalo en Configuración.
        </p>
      ) : (
        <DataTable
          columns={columns}
          data={data ?? []}
          isLoading={isLoading}
          caption="Boletas electrónicas"
          emptyMessage="Aún no hay boletas. Se generan al cobrar con facturación activa."
        />
      )}
    </div>
  );
}
