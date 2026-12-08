import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { trpc } from '@/lib/trpc';

const ROLE_LABEL: Record<string, string> = {
  OWNER: 'Dueño',
  ADMIN: 'Administrador',
  RECEPTIONIST: 'Recepción',
};

export function TeamPage() {
  const { data, isLoading, isError, error } = trpc.users.list.useQuery();

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Equipo</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading && <p className="text-sm text-[var(--color-muted-foreground)]">Cargando…</p>}
        {isError && (
          <p role="alert" className="text-sm text-[var(--color-destructive)]">
            {error.message}
          </p>
        )}
        {data && (
          <table className="w-full text-left text-sm">
            <thead className="text-[var(--color-muted-foreground)]">
              <tr>
                <th className="py-2 font-medium">Nombre</th>
                <th className="py-2 font-medium">Correo</th>
                <th className="py-2 font-medium">Rol</th>
              </tr>
            </thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id} className="border-t border-[var(--color-border)]">
                  <td className="py-2">
                    {u.firstName} {u.lastName}
                  </td>
                  <td className="py-2">{u.email}</td>
                  <td className="py-2">{ROLE_LABEL[u.role] ?? u.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
