import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ROLES,
  createUserSchema,
  resetUserPasswordSchema,
  roleLabel,
  updateUserSchema,
  type CreateUserInput,
  type ResetUserPasswordInput,
  type Role,
  type UpdateUserInput,
} from '@crm-gym/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/toaster';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/features/auth/auth-types';

type User = RouterOutputs['users']['list'][number];

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function RoleField({
  value,
  onChange,
  error,
  roles,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  roles: readonly Role[];
}) {
  return (
    <Field label="Rol" htmlFor="role" error={error}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="role">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {roles.map((role) => (
            <SelectItem key={role} value={role}>
              {roleLabel(role)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/** El rol OWNER solo lo puede asignar otro OWNER (se valida también en el backend). */
function assignableRoles(canAssignOwner: boolean): readonly Role[] {
  return canAssignOwner ? ROLES : ROLES.filter((role) => role !== 'OWNER');
}

export function CreateUserDialog({
  open,
  onOpenChange,
  canAssignOwner,
}: DialogProps & { canAssignOwner: boolean }) {
  const utils = trpc.useUtils();
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { email: '', firstName: '', lastName: '', role: 'RECEPTIONIST', password: '' },
  });

  const mutation = trpc.users.create.useMutation({
    onSuccess: async () => {
      await utils.users.list.invalidate();
      toast.success('Usuario creado.');
      reset();
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogDescription>Crea una cuenta para un empleado del gimnasio.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombres" htmlFor="firstName" error={errors.firstName?.message}>
              <Input id="firstName" {...register('firstName')} />
            </Field>
            <Field label="Apellidos" htmlFor="lastName" error={errors.lastName?.message}>
              <Input id="lastName" {...register('lastName')} />
            </Field>
          </div>
          <Field label="Correo" htmlFor="email" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="off" {...register('email')} />
          </Field>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <RoleField
                value={field.value}
                onChange={field.onChange}
                error={errors.role?.message}
                roles={assignableRoles(canAssignOwner)}
              />
            )}
          />
          <Field
            label="Contraseña"
            htmlFor="password"
            error={errors.password?.message}
            hint="Mínimo 8 caracteres, con mayúscula, minúscula y número."
          >
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              {...register('password')}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Creando…' : 'Crear usuario'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditUserDialog({
  open,
  onOpenChange,
  user,
  canAssignOwner,
}: DialogProps & { user: User; canAssignOwner: boolean }) {
  const utils = trpc.useUtils();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
    },
  });

  const mutation = trpc.users.update.useMutation({
    onSuccess: async () => {
      await utils.users.list.invalidate();
      toast.success('Usuario actualizado.');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar usuario</DialogTitle>
          <DialogDescription>{user.email}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombres" htmlFor="firstName" error={errors.firstName?.message}>
              <Input id="firstName" {...register('firstName')} />
            </Field>
            <Field label="Apellidos" htmlFor="lastName" error={errors.lastName?.message}>
              <Input id="lastName" {...register('lastName')} />
            </Field>
          </div>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <RoleField
                value={field.value}
                onChange={field.onChange}
                error={errors.role?.message}
                roles={assignableRoles(canAssignOwner)}
              />
            )}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ResetPasswordDialog({ open, onOpenChange, user }: DialogProps & { user: User }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ResetUserPasswordInput>({
    resolver: zodResolver(resetUserPasswordSchema),
    defaultValues: { id: user.id, password: '' },
  });

  const mutation = trpc.users.resetPassword.useMutation({
    onSuccess: () => {
      toast.success('Contraseña restablecida.');
      reset({ id: user.id, password: '' });
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Restablecer contraseña</DialogTitle>
          <DialogDescription>
            Define una nueva contraseña para {user.firstName} {user.lastName}.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <Field
            label="Nueva contraseña"
            htmlFor="password"
            error={errors.password?.message}
            hint="Mínimo 8 caracteres, con mayúscula, minúscula y número."
          >
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              {...register('password')}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Guardando…' : 'Restablecer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
