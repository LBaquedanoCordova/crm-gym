import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { adjustStockSchema, STOCK_ADJUST_MODE_LABELS, STOCK_ADJUST_MODES } from '@crm-gym/shared';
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

type Product = RouterOutputs['inventory']['products']['list'][number];

interface Props {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Ajuste manual de stock (reposición/corrección), auditado. SET fija; ADD suma/resta. */
export function AdjustStockDialog({ product, open, onOpenChange }: Props) {
  const utils = trpc.useUtils();
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(adjustStockSchema),
    defaultValues: { id: product?.id ?? '', mode: 'ADD', quantity: 0, reason: '' },
  });

  useEffect(() => {
    if (open && product) {
      reset({ id: product.id, mode: 'ADD', quantity: 0, reason: '' });
    }
  }, [open, product, reset]);

  const mutation = trpc.inventory.products.adjustStock.useMutation({
    onSuccess: async () => {
      await utils.inventory.products.list.invalidate();
      toast.success('Stock ajustado.');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = handleSubmit((values) => mutation.mutate(values));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajustar stock</DialogTitle>
          <DialogDescription>
            {product ? `${product.name} — stock actual: ${product.stock}.` : ''}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Modo" htmlFor="mode" error={errors.mode?.message}>
              <Controller
                control={control}
                name="mode"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STOCK_ADJUST_MODES.map((mode) => (
                        <SelectItem key={mode} value={mode}>
                          {STOCK_ADJUST_MODE_LABELS[mode]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field
              label="Cantidad"
              htmlFor="quantity"
              error={errors.quantity?.message}
              hint="En modo Sumar/restar puede ser negativa (p. ej. merma)."
            >
              <Input
                id="quantity"
                type="number"
                aria-invalid={!!errors.quantity}
                {...register('quantity', { valueAsNumber: true })}
              />
            </Field>
          </div>
          <Field label="Motivo (opcional)" htmlFor="reason" error={errors.reason?.message}>
            <Input id="reason" {...register('reason')} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Ajustando…' : 'Ajustar stock'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
