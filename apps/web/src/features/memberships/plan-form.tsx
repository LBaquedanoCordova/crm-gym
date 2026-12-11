import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  MEMBERSHIP_PLAN_KINDS,
  MEMBERSHIP_PLAN_KIND_LABELS,
  createPlanSchema,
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

type Plan = RouterOutputs['plans']['list'][number];

interface PlanFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan?: Plan;
}

export function PlanForm({ open, onOpenChange, plan }: PlanFormProps) {
  const isEdit = Boolean(plan);
  const utils = trpc.useUtils();

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createPlanSchema),
    defaultValues: {
      name: plan?.name ?? '',
      kind: plan?.kind ?? 'TIME_BASED',
      durationDays: plan?.durationDays ?? 30,
      price: plan?.price ?? 0,
      isActive: plan?.isActive ?? true,
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        name: plan?.name ?? '',
        kind: plan?.kind ?? 'TIME_BASED',
        durationDays: plan?.durationDays ?? 30,
        price: plan?.price ?? 0,
        isActive: plan?.isActive ?? true,
      });
    }
  }, [open, plan, reset]);

  const onSuccess = async (message: string) => {
    await utils.plans.list.invalidate();
    toast.success(message);
    onOpenChange(false);
  };

  const createMutation = trpc.plans.create.useMutation({
    onSuccess: () => onSuccess('Plan creado.'),
    onError: (error) => toast.error(error.message),
  });
  const updateMutation = trpc.plans.update.useMutation({
    onSuccess: () => onSuccess('Plan actualizado.'),
    onError: (error) => toast.error(error.message),
  });

  const pending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = handleSubmit((values) => {
    if (plan) {
      updateMutation.mutate({ ...values, id: plan.id });
    } else {
      createMutation.mutate(values);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar plan' : 'Nuevo plan'}</DialogTitle>
          <DialogDescription>
            Define el catálogo de planes y precios del gimnasio (en soles).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input id="name" aria-invalid={!!errors.name} {...register('name')} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo" htmlFor="kind" error={errors.kind?.message}>
              <Controller
                control={control}
                name="kind"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="kind">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MEMBERSHIP_PLAN_KINDS.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {MEMBERSHIP_PLAN_KIND_LABELS[kind]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field
              label="Duración (días)"
              htmlFor="durationDays"
              error={errors.durationDays?.message}
            >
              <Input
                id="durationDays"
                type="number"
                min={1}
                aria-invalid={!!errors.durationDays}
                {...register('durationDays', { valueAsNumber: true })}
              />
            </Field>
          </div>

          <Field label="Precio (S/)" htmlFor="price" error={errors.price?.message}>
            <Input
              id="price"
              type="number"
              min={0}
              step="0.01"
              aria-invalid={!!errors.price}
              {...register('price', { valueAsNumber: true })}
            />
          </Field>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-[var(--color-input)]"
              {...register('isActive')}
            />
            Plan activo (disponible para asignar)
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear plan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
