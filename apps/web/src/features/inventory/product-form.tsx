import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createProductSchema, type CreateProductInput } from '@crm-gym/shared';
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toaster';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/features/auth/auth-types';

type Product = RouterOutputs['inventory']['products']['list'][number];

interface ProductFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: Product;
}

export function ProductForm({ open, onOpenChange, product }: ProductFormProps) {
  const isEdit = Boolean(product);
  const utils = trpc.useUtils();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createProductSchema),
    defaultValues: {
      name: product?.name ?? '',
      price: product?.price ?? 0,
      stock: product?.stock ?? 0,
      lowStockThreshold: product?.lowStockThreshold ?? 0,
      isActive: product?.isActive ?? true,
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        name: product?.name ?? '',
        price: product?.price ?? 0,
        stock: product?.stock ?? 0,
        lowStockThreshold: product?.lowStockThreshold ?? 0,
        isActive: product?.isActive ?? true,
      });
    }
  }, [open, product, reset]);

  const onSuccess = async (message: string) => {
    await utils.inventory.products.list.invalidate();
    toast.success(message);
    onOpenChange(false);
  };

  const createMutation = trpc.inventory.products.create.useMutation({
    onSuccess: () => onSuccess('Producto creado.'),
    onError: (error) => toast.error(error.message),
  });
  const updateMutation = trpc.inventory.products.update.useMutation({
    onSuccess: () => onSuccess('Producto actualizado.'),
    onError: (error) => toast.error(error.message),
  });

  const pending = createMutation.isPending || updateMutation.isPending;

  // Confirmación cuando una edición DESACTIVA el producto (true→false): el stock no se
  // envía desde aquí (se mueve por "Ajustar stock" o venta), así que se omite al guardar.
  const [pendingDeactivate, setPendingDeactivate] = useState<CreateProductInput | null>(null);

  const saveEdit = (values: CreateProductInput, id: string) => {
    const { stock: _stock, ...rest } = values;
    updateMutation.mutate({ ...rest, id });
  };

  const onSubmit = handleSubmit((values) => {
    if (product) {
      if (product.isActive && !values.isActive) {
        setPendingDeactivate(values);
        return;
      }
      saveEdit(values, product.id);
    } else {
      createMutation.mutate(values);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar producto' : 'Nuevo producto'}</DialogTitle>
          <DialogDescription>
            Define el catálogo de productos del gimnasio (precios en soles).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input id="name" aria-invalid={!!errors.name} {...register('name')} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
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
            <Field
              label={isEdit ? 'Stock actual' : 'Stock inicial'}
              htmlFor="stock"
              error={errors.stock?.message}
              hint={isEdit ? 'Para reponer o corregir usa “Ajustar stock”.' : undefined}
            >
              <Input
                id="stock"
                type="number"
                min={0}
                // En edición el stock es de solo lectura: se mueve por "Ajustar stock" o
                // por una venta/anulación (siempre auditado), nunca al editar la ficha.
                disabled={isEdit}
                aria-invalid={!!errors.stock}
                {...register('stock', { valueAsNumber: true })}
              />
            </Field>
          </div>

          <Field
            label="Umbral de stock bajo"
            htmlFor="lowStockThreshold"
            error={errors.lowStockThreshold?.message}
            hint="Se marca el producto cuando el stock es menor o igual a este valor."
          >
            <Input
              id="lowStockThreshold"
              type="number"
              min={0}
              aria-invalid={!!errors.lowStockThreshold}
              {...register('lowStockThreshold', { valueAsNumber: true })}
            />
          </Field>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-[var(--color-input)]"
              {...register('isActive')}
            />
            Producto activo (disponible para vender)
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear producto'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      <AlertDialog
        open={pendingDeactivate != null}
        onOpenChange={(value) => !value && setPendingDeactivate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar el producto?</AlertDialogTitle>
            <AlertDialogDescription>
              «{product?.name}» dejará de estar disponible para vender. Se preserva su historial;
              puedes reactivarlo más adelante.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDeactivate && product) saveEdit(pendingDeactivate, product.id);
                setPendingDeactivate(null);
              }}
            >
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
