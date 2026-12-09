import { roleLabel } from '@crm-gym/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { trpc } from '@/lib/trpc';

export function HomePage() {
  const {
    data: user,
    isLoading,
    isError,
    error,
  } = trpc.users.whoami.useQuery(undefined, {
    staleTime: Infinity,
  });

  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle as="h1">
          {user ? `Hola, ${user.firstName} ${user.lastName}` : 'Inicio'}
        </CardTitle>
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
            {error.message || 'No se pudo cargar tu información.'}
          </p>
        )}
        {user && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-[var(--color-muted-foreground)]">Correo</dt>
            <dd>{user.email}</dd>
            <dt className="text-[var(--color-muted-foreground)]">Rol</dt>
            <dd>{roleLabel(user.role)}</dd>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
