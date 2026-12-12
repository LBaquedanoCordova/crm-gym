import { useState } from 'react';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { useDebounce } from '@/lib/use-debounce';
import { trpc } from '@/lib/trpc';

export function AuditLogPage() {
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const debouncedAction = useDebounce(action, 300);

  const { data, isLoading, isError, error } = trpc.audit.list.useQuery({
    action: debouncedAction || undefined,
    from: from || undefined,
    to: to || undefined,
    page,
    pageSize: 20,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader title="Auditoría" description="Quién hizo qué y cuándo en el sistema." />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="action-filter">Acción</Label>
          <Input
            id="action-filter"
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              setPage(1);
            }}
            placeholder="p. ej. client.create"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="from-filter">Desde</Label>
          <Input
            id="from-filter"
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="to-filter">Hasta</Label>
          <Input
            id="to-filter"
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {isError ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      ) : isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-card)]">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Registro de auditoría</caption>
              <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Fecha
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Usuario
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Acción
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Entidad
                  </th>
                </tr>
              </thead>
              <tbody>
                {data && data.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-10 text-center text-[var(--color-muted-foreground)]"
                    >
                      Sin registros para el filtro.
                    </td>
                  </tr>
                ) : (
                  data?.items.map((entry) => (
                    <tr
                      key={entry.id}
                      className="border-b border-[var(--color-border)] last:border-0"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-[var(--color-muted-foreground)]">
                        {formatDate(entry.createdAt)}
                      </td>
                      <td className="px-4 py-3">{entry.actorName}</td>
                      <td className="px-4 py-3 font-mono text-xs">{entry.action}</td>
                      <td className="px-4 py-3 text-[var(--color-muted-foreground)]">
                        {entry.entity}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {data && data.total > data.pageSize && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-[var(--color-muted-foreground)]">
                Página {data.page} de {totalPages} · {data.total} registros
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
    </div>
  );
}
