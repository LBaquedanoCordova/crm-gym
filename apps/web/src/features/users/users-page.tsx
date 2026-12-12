import { useState } from 'react';
import { roleLabel } from '@crm-gym/shared';
import { MoreHorizontal, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toaster';
import { trpc } from '@/lib/trpc';
import { CreateUserDialog, EditUserDialog, ResetPasswordDialog } from './user-dialogs';
import type { RouterOutputs } from '@/features/auth/auth-types';

type User = RouterOutputs['users']['list'][number];

export function UsersPage() {
  const utils = trpc.useUtils();
  const { data: me } = trpc.users.whoami.useQuery(undefined, { staleTime: Infinity });
  const { data, isLoading, isError, error } = trpc.users.list.useQuery();

  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [deleteUser, setDeleteUser] = useState<User | null>(null);

  const isOwner = me?.role === 'OWNER';

  const setActive = trpc.users.setActive.useMutation({
    onSuccess: async () => {
      await utils.users.list.invalidate();
      toast.success('Usuario actualizado.');
    },
    onError: (err) => toast.error(err.message),
  });

  const remove = trpc.users.remove.useMutation({
    onSuccess: async () => {
      await utils.users.list.invalidate();
      toast.success('Usuario eliminado.');
      setDeleteUser(null);
    },
    onError: (err) => {
      toast.error(err.message);
      setDeleteUser(null);
    },
  });

  return (
    <div>
      <PageHeader
        title="Usuarios"
        description="Empleados con acceso al sistema y sus roles."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Nuevo usuario
          </Button>
        }
      />

      {isError ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      ) : isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-card)]">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Usuarios del equipo</caption>
            <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Nombre
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Correo
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Rol
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Estado
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data?.map((user) => {
                const isSelf = user.id === me?.id;
                // Solo un dueño gestiona cuentas de dueño (se revalida en el backend).
                const canManage = isOwner || user.role !== 'OWNER';
                return (
                  <tr key={user.id} className="border-b border-[var(--color-border)] last:border-0">
                    <td className="px-4 py-3 font-medium">
                      {user.firstName} {user.lastName}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted-foreground)]">{user.email}</td>
                    <td className="px-4 py-3">{roleLabel(user.role)}</td>
                    <td className="px-4 py-3">
                      {user.isActive ? (
                        <Badge variant="success">Activo</Badge>
                      ) : (
                        <Badge variant="muted">Inactivo</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Acciones de ${user.firstName}`}
                            >
                              <MoreHorizontal className="h-4 w-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setEditUser(user)}>
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setResetUser(user)}>
                              Restablecer contraseña
                            </DropdownMenuItem>
                            {!isSelf && (
                              <DropdownMenuItem
                                onSelect={() =>
                                  setActive.mutate({ id: user.id, isActive: !user.isActive })
                                }
                              >
                                {user.isActive ? 'Desactivar' : 'Activar'}
                              </DropdownMenuItem>
                            )}
                            {!isSelf && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem destructive onSelect={() => setDeleteUser(user)}>
                                  Eliminar
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <span className="text-[var(--color-muted-foreground)]" aria-hidden>
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <CreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        canAssignOwner={Boolean(isOwner)}
      />
      {editUser && (
        <EditUserDialog
          open={editUser != null}
          onOpenChange={(open) => !open && setEditUser(null)}
          user={editUser}
          canAssignOwner={Boolean(isOwner)}
        />
      )}
      {resetUser && (
        <ResetPasswordDialog
          open={resetUser != null}
          onOpenChange={(open) => !open && setResetUser(null)}
          user={resetUser}
        />
      )}

      <AlertDialog open={deleteUser != null} onOpenChange={(open) => !open && setDeleteUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el usuario?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará la cuenta de {deleteUser?.firstName} {deleteUser?.lastName}. Esta acción
              no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteUser && remove.mutate({ id: deleteUser.id })}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
