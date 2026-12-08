import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { trpc } from '@/lib/trpc';

const ROLE_LABEL: Record<string, string> = {
  OWNER: 'Dueño',
  ADMIN: 'Administrador',
  RECEPTIONIST: 'Recepción',
};

export function HomePage() {
  const { data: user } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });
  if (!user) return null;

  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>
          Hola, {user.firstName} {user.lastName}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-[var(--color-muted-foreground)]">Correo</dt>
          <dd>{user.email}</dd>
          <dt className="text-[var(--color-muted-foreground)]">Rol</dt>
          <dd>{ROLE_LABEL[user.role] ?? user.role}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}
