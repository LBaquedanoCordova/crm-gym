import { roleLabel } from '@crm-gym/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { trpc } from '@/lib/trpc';

export function TeamPage() {
  const { data, isLoading, isError, error } = trpc.users.list.useQuery();

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle as="h1">Equipo</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading && (
          <p
            role="status"
            aria-live="polite"
            className="text-sm text-[var(--color-muted-foreground)]"
          >
            Cargando…
          </p>
        )}
        {isError && (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {error.message}
          </p>
        )}
        {data && data.length === 0 && (
          <p className="text-sm text-[var(--color-muted-foreground)]">
            No hay usuarios registrados.
          </p>
        )}
        {data && data.length > 0 && (
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Usuarios del equipo</caption>
            <thead className="text-[var(--color-muted-foreground)]">
              <tr>
                <th scope="col" className="py-2 font-medium">
                  Nombre
                </th>
                <th scope="col" className="py-2 font-medium">
                  Correo
                </th>
                <th scope="col" className="py-2 font-medium">
                  Rol
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id} className="border-t border-[var(--color-border)]">
                  <td className="py-2">
                    {u.firstName} {u.lastName}
                  </td>
                  <td className="py-2">{u.email}</td>
                  <td className="py-2">{roleLabel(u.role)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
