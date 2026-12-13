import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import type { z } from 'zod';
import {
  DISCOUNT_TYPES,
  DISCOUNT_TYPE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  collectMembershipSchema,
  type CollectMembershipInput,
  type CollectOperation,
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
import { formatCurrency } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import type { RouterOutputs } from '@/features/auth/auth-types';
import { ReceiptDialog } from './receipt-dialog';

type Receipt = RouterOutputs['payments']['collect']['receipt'];
// El resolver transforma `startDate` (texto) a Date, por lo que los tipos de
// entrada y salida del formulario difieren: useForm usa ambos.
type CollectFormInput = z.input<typeof collectMembershipSchema>;

interface Props {
  clientId: string;
  clientName: string;
  operation: CollectOperation;
  /** Requerido para renovar. */
  membershipId?: string;
  /** Plan sugerido (p. ej. el actual al renovar). */
  defaultPlanId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Cobro de membresía (asignación o renovación). El pago y la activación de la
 * membresía son atómicos en el backend; exige una caja abierta. Al confirmar,
 * muestra el recibo interno.
 */
export function CollectDialog({
  clientId,
  clientName,
  operation,
  membershipId,
  defaultPlanId,
  open,
  onOpenChange,
}: Props) {
  const can = useCan();
  const utils = trpc.useUtils();
  const { data: plans } = trpc.plans.list.useQuery();
  const { data: cash, isLoading: cashLoading } = trpc.cash.current.useQuery();
  const [discountEnabled, setDiscountEnabled] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const activePlans = (plans ?? []).filter((plan) => plan.isActive);
  const cashOpen = cash != null;

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CollectFormInput, unknown, CollectMembershipInput>({
    resolver: zodResolver(collectMembershipSchema),
    defaultValues:
      operation === 'ASSIGN'
        ? { operation: 'ASSIGN', clientId, planId: '', method: 'CASH' }
        : {
            operation: 'RENEW',
            membershipId: membershipId ?? '',
            planId: defaultPlanId ?? '',
            method: 'CASH',
          },
  });

  const mutation = trpc.payments.collect.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        utils.clients.getById.invalidate({ id: clientId }),
        utils.memberships.list.invalidate(),
        utils.cash.current.invalidate(),
      ]);
      toast.success('Cobro registrado.');
      onOpenChange(false);
      reset();
      setDiscountEnabled(false);
      setReceipt(result.receipt);
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = handleSubmit((values) => {
    mutation.mutate(
      discountEnabled ? values : { ...values, discountType: undefined, discountPercent: undefined },
    );
  });

  const title =
    operation === 'ASSIGN' ? 'Cobrar y asignar membresía' : 'Cobrar y renovar membresía';

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {operation === 'ASSIGN'
                ? `Asigna un plan y registra el pago de ${clientName}.`
                : 'Extiende la membresía y registra el pago.'}
            </DialogDescription>
          </DialogHeader>

          {!cashLoading && !cashOpen ? (
            <div className="flex flex-col gap-3 rounded-md border border-[var(--color-border)] p-4 text-sm">
              <p role="alert" className="text-[var(--color-muted-foreground)]">
                No hay una caja abierta. Abre la caja para poder cobrar.
              </p>
              <Button asChild variant="outline">
                <Link to="/cash" onClick={() => onOpenChange(false)}>
                  Ir a Caja
                </Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
              <Field label="Plan" htmlFor="planId" error={errors.planId?.message}>
                <Controller
                  control={control}
                  name="planId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="planId">
                        <SelectValue placeholder="Selecciona un plan" />
                      </SelectTrigger>
                      <SelectContent>
                        {activePlans.map((plan) => (
                          <SelectItem key={plan.id} value={plan.id}>
                            {plan.name} · {formatCurrency(plan.price)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>

              <Field label="Medio de pago" htmlFor="method" error={errors.method?.message}>
                <Controller
                  control={control}
                  name="method"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="method">
                        <SelectValue placeholder="Selecciona el medio" />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_METHODS.map((method) => (
                          <SelectItem key={method} value={method}>
                            {PAYMENT_METHOD_LABELS[method]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>

              {operation === 'ASSIGN' && (
                <Field label="Fecha de inicio" htmlFor="startDate" hint="Por defecto, hoy.">
                  <Controller
                    control={control}
                    name="startDate"
                    render={({ field }) => (
                      <Input
                        id="startDate"
                        type="date"
                        value={typeof field.value === 'string' ? field.value : ''}
                        onChange={(event) => field.onChange(event.target.value || undefined)}
                      />
                    )}
                  />
                </Field>
              )}

              {can('membership:discount') && (
                <div className="flex flex-col gap-3 rounded-md border border-[var(--color-border)] p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={discountEnabled}
                      onChange={(event) => setDiscountEnabled(event.target.checked)}
                      className="h-4 w-4 rounded border-[var(--color-input)]"
                    />
                    Aplicar descuento
                  </label>
                  {discountEnabled && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        label="Tipo"
                        htmlFor="discountType"
                        error={errors.discountType?.message}
                      >
                        <Controller
                          control={control}
                          name="discountType"
                          render={({ field }) => (
                            <Select value={field.value ?? ''} onValueChange={field.onChange}>
                              <SelectTrigger id="discountType">
                                <SelectValue placeholder="Selecciona" />
                              </SelectTrigger>
                              <SelectContent>
                                {DISCOUNT_TYPES.map((type) => (
                                  <SelectItem key={type} value={type}>
                                    {DISCOUNT_TYPE_LABELS[type]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </Field>
                      <Field
                        label="Porcentaje (%)"
                        htmlFor="discountPercent"
                        error={errors.discountPercent?.message}
                      >
                        <Input
                          id="discountPercent"
                          type="number"
                          min={0}
                          max={100}
                          {...register('discountPercent', { valueAsNumber: true })}
                        />
                      </Field>
                    </div>
                  )}
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={mutation.isPending}>
                  {mutation.isPending ? 'Cobrando…' : 'Cobrar'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ReceiptDialog
        receipt={receipt}
        open={receipt != null}
        onOpenChange={(value) => {
          if (!value) setReceipt(null);
        }}
      />
    </>
  );
}
