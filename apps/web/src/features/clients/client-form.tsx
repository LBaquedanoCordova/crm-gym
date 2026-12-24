import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { DOCUMENT_TYPES, createClientSchema, documentTypeLabel } from '@crm-gym/shared';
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
import { limaTodayYmd } from '@/lib/format';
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

type ClientListItem = RouterOutputs['clients']['list']['items'][number];

interface ClientFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Si se pasa, el formulario edita ese cliente; si no, crea uno nuevo. */
  client?: ClientListItem;
}

function toDateInput(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date || typeof value === 'string' || typeof value === 'number') {
    return new Date(value).toISOString().slice(0, 10);
  }
  return '';
}

export function ClientForm({ open, onOpenChange, client }: ClientFormProps) {
  const isEdit = Boolean(client);
  const utils = trpc.useUtils();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createClientSchema),
    defaultValues: {
      firstName: client?.firstName ?? '',
      lastName: client?.lastName ?? '',
      documentType: client?.documentType ?? 'DNI',
      documentNumber: client?.documentNumber ?? '',
      phone: client?.phone ?? undefined,
      email: client?.email ?? undefined,
      birthDate: client?.birthDate ? new Date(client.birthDate) : undefined,
    },
  });

  // Reinicia el formulario cada vez que se abre con un cliente distinto.
  useEffect(() => {
    if (open) {
      reset({
        firstName: client?.firstName ?? '',
        lastName: client?.lastName ?? '',
        documentType: client?.documentType ?? 'DNI',
        documentNumber: client?.documentNumber ?? '',
        phone: client?.phone ?? undefined,
        email: client?.email ?? undefined,
        birthDate: client?.birthDate ? new Date(client.birthDate) : undefined,
      });
    }
  }, [open, client, reset]);

  const onSuccess = async (message: string) => {
    await utils.clients.invalidate();
    toast.success(message);
    onOpenChange(false);
  };

  const createMutation = trpc.clients.create.useMutation({
    onSuccess: () => onSuccess('Cliente creado.'),
    onError: (error) => toast.error(error.message),
  });
  const updateMutation = trpc.clients.update.useMutation({
    onSuccess: () => onSuccess('Cliente actualizado.'),
    onError: (error) => toast.error(error.message),
  });

  const pending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = handleSubmit((values) => {
    if (client) {
      // El documento (tipo/número) es inmutable: no se envía en la edición.
      const { documentType: _dt, documentNumber: _dn, ...editable } = values;
      void _dt;
      void _dn;
      updateMutation.mutate({ ...editable, id: client.id });
    } else {
      createMutation.mutate(values);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // En edición no enfocamos ningún campo al abrir (evita el anillo de
        // foco sobre "Nombres"); en alta se conserva el autofoco para agilizar.
        onOpenAutoFocus={isEdit ? (event) => event.preventDefault() : undefined}
      >
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>
            Datos del cliente del gimnasio. El código de acceso (QR) se genera automáticamente.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombres" htmlFor="firstName" error={errors.firstName?.message}>
              <Input id="firstName" aria-invalid={!!errors.firstName} {...register('firstName')} />
            </Field>
            <Field label="Apellidos" htmlFor="lastName" error={errors.lastName?.message}>
              <Input id="lastName" aria-invalid={!!errors.lastName} {...register('lastName')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Tipo de documento"
              htmlFor="documentType"
              error={errors.documentType?.message}
            >
              <Controller
                control={control}
                name="documentType"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isEdit}>
                    <SelectTrigger id="documentType" aria-invalid={!!errors.documentType}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DOCUMENT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {documentTypeLabel(type)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field
              label="Número de documento"
              htmlFor="documentNumber"
              error={errors.documentNumber?.message}
              hint={isEdit ? 'El documento no se puede modificar.' : undefined}
            >
              <Input
                id="documentNumber"
                aria-invalid={!!errors.documentNumber}
                disabled={isEdit}
                {...register('documentNumber')}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Teléfono" htmlFor="phone" error={errors.phone?.message}>
              <Input id="phone" autoComplete="tel" {...register('phone')} />
            </Field>
            <Field label="Correo" htmlFor="email" error={errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" {...register('email')} />
            </Field>
          </div>

          <Field label="Fecha de nacimiento" htmlFor="birthDate" error={errors.birthDate?.message}>
            <Controller
              control={control}
              name="birthDate"
              render={({ field }) => (
                <Input
                  id="birthDate"
                  type="date"
                  max={limaTodayYmd()}
                  value={toDateInput(field.value)}
                  onChange={(event) => field.onChange(event.target.value || undefined)}
                />
              )}
            />
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear cliente'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
