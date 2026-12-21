import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  MEMBERSHIP_PLAN_KINDS,
  MEMBERSHIP_PLAN_KIND_LABELS,
  PLAN_DURATION_UNITS,
  PLAN_DURATION_UNIT_LABELS,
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
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createPlanSchema),
    defaultValues: {
      name: plan?.name ?? '',
      kind: plan?.kind ?? 'TIME_BASED',
      durationUnit: plan?.durationUnit ?? 'MONTH',
      durationValue: plan?.durationValue ?? 1,
      price: plan?.price ?? 0,
      isActive: plan?.isActive ?? true,
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        name: plan?.name ?? '',
        kind: plan?.kind ?? 'TIME_BASED',
        durationUnit: plan?.durationUnit ?? 'MONTH',
        durationValue: plan?.durationValue ?? 1,
        price: plan?.price ?? 0,
        isActive: plan?.isActive ?? true,
      });
    }
  }, [open, plan, reset]);

  // El pase diario tiene vigencia fija de 1 día: se bloquea la duración.
  const isDailyPass = watch('kind') === 'DAILY_PASS';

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
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      // El pase diario fija la vigencia en 1 día (DAY/1).
                      if (value === 'DAILY_PASS') {
                        setValue('durationUnit', 'DAY');
                        setValue('durationValue', 1);
                      }
                    }}
                  >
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
            <Field label="Unidad" htmlFor="durationUnit" error={errors.durationUnit?.message}>
              <Controller
                control={control}
                name="durationUnit"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isDailyPass}>
                    <SelectTrigger id="durationUnit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLAN_DURATION_UNITS.map((unit) => (
                        <SelectItem key={unit} value={unit}>
                          {PLAN_DURATION_UNIT_LABELS[unit]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>

          <Field
            label="Duración"
            htmlFor="durationValue"
            error={errors.durationValue?.message}
            hint={
              isDailyPass
                ? 'El pase diario dura 1 día.'
                : 'Los planes en meses vencen el día anterior al mismo día del mes siguiente (p. ej. 1/12 → 31/12).'
            }
          >
            <Input
              id="durationValue"
              type="number"
              min={1}
              readOnly={isDailyPass}
              aria-invalid={!!errors.durationValue}
              {...register('durationValue', { valueAsNumber: true })}
            />
          </Field>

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
