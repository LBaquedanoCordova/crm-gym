import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  DISCOUNT_TYPES,
  DISCOUNT_TYPE_LABELS,
  MAX_FREEZE_DAYS_PER_PERIOD,
  assignMembershipSchema,
  freezeMembershipSchema,
  renewMembershipSchema,
} from '@crm-gym/shared';
import { Snowflake, Ban, RefreshCw, Plus, Play } from 'lucide-react';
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
  AlertDialogTrigger,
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

type ClientDetail = RouterOutputs['clients']['getById'];
type PlanOption = RouterOutputs['plans']['list'][number];

function toDateInput(value: unknown): string {
  if (value instanceof Date || typeof value === 'string' || typeof value === 'number') {
    return new Date(value).toISOString().slice(0, 10);
  }
  return '';
}

interface Props {
  client: ClientDetail;
}

/** Acciones sobre la membresía del cliente, según su estado y el rol. */
export function MembershipActions({ client }: Props) {
  const can = useCan();
  const [assignOpen, setAssignOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [freezeOpen, setFreezeOpen] = useState(false);

  const current = client.currentMembership;
  const hasActive = current != null && (current.status === 'ACTIVE' || current.status === 'FROZEN');
  const isFrozen = current?.status === 'FROZEN';

  return (
    <div className="flex flex-wrap gap-2">
      {!hasActive && can('membership:assign') && (
        <>
          <Button size="sm" onClick={() => setAssignOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Asignar membresía
          </Button>
          <AssignDialog client={client} open={assignOpen} onOpenChange={setAssignOpen} />
        </>
      )}

      {hasActive && current && (
        <>
          {can('membership:renew') && (
            <>
              <Button size="sm" variant="outline" onClick={() => setRenewOpen(true)}>
                <RefreshCw className="h-4 w-4" aria-hidden />
                Renovar
              </Button>
              <RenewDialog
                membershipId={current.id}
                planId={current.planId}
                clientId={client.id}
                open={renewOpen}
                onOpenChange={setRenewOpen}
              />
            </>
          )}
          {can('membership:freeze') &&
            (isFrozen ? (
              <ResumeAction membershipId={current.id} clientId={client.id} />
            ) : (
              <>
                <Button size="sm" variant="outline" onClick={() => setFreezeOpen(true)}>
                  <Snowflake className="h-4 w-4" aria-hidden />
                  Congelar
                </Button>
                <FreezeDialog
                  membershipId={current.id}
                  remainingDays={MAX_FREEZE_DAYS_PER_PERIOD - current.frozenDaysUsed}
                  clientId={client.id}
                  open={freezeOpen}
                  onOpenChange={setFreezeOpen}
                />
              </>
            ))}
          {can('membership:cancel') && (
            <CancelAction membershipId={current.id} clientId={client.id} />
          )}
        </>
      )}
    </div>
  );
}

function ResumeAction({ membershipId, clientId }: { membershipId: string; clientId: string }) {
  const utils = trpc.useUtils();
  const mutation = trpc.memberships.resume.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: clientId });
      await utils.memberships.list.invalidate();
      toast.success('Membresía reanudada.');
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate({ membershipId })}
    >
      <Play className="h-4 w-4" aria-hidden />
      {mutation.isPending ? 'Reanudando…' : 'Reanudar'}
    </Button>
  );
}

function usePlans(): PlanOption[] {
  const { data } = trpc.plans.list.useQuery();
  return (data ?? []).filter((plan) => plan.isActive);
}

function PlanSelect({
  plans,
  value,
  onChange,
}: {
  plans: PlanOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id="planId">
        <SelectValue placeholder="Selecciona un plan" />
      </SelectTrigger>
      <SelectContent>
        {plans.map((plan) => (
          <SelectItem key={plan.id} value={plan.id}>
            {plan.name} · {formatCurrency(plan.price)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AssignDialog({
  client,
  open,
  onOpenChange,
}: {
  client: ClientDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const can = useCan();
  const utils = trpc.useUtils();
  const plans = usePlans();
  const [discountEnabled, setDiscountEnabled] = useState(false);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(assignMembershipSchema),
    defaultValues: { clientId: client.id, planId: '' },
  });

  const mutation = trpc.memberships.assign.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: client.id });
      await utils.memberships.list.invalidate();
      toast.success('Membresía asignada.');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = handleSubmit((values) => {
    mutation.mutate(
      discountEnabled ? values : { ...values, discountType: undefined, discountPercent: undefined },
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar membresía</DialogTitle>
          <DialogDescription>
            Asigna un plan vigente a {client.firstName} {client.lastName}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field label="Plan" htmlFor="planId" error={errors.planId?.message}>
            <Controller
              control={control}
              name="planId"
              render={({ field }) => (
                <PlanSelect plans={plans} value={field.value} onChange={field.onChange} />
              )}
            />
          </Field>
          <Field label="Fecha de inicio" htmlFor="startDate" hint="Por defecto, hoy.">
            <Controller
              control={control}
              name="startDate"
              render={({ field }) => (
                <Input
                  id="startDate"
                  type="date"
                  value={toDateInput(field.value)}
                  onChange={(event) => field.onChange(event.target.value || undefined)}
                />
              )}
            />
          </Field>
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
                  <Field label="Tipo" htmlFor="discountType" error={errors.discountType?.message}>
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
              {mutation.isPending ? 'Asignando…' : 'Asignar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenewDialog({
  membershipId,
  planId,
  clientId,
  open,
  onOpenChange,
}: {
  membershipId: string;
  planId: string;
  clientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const can = useCan();
  const utils = trpc.useUtils();
  const plans = usePlans();
  const [discountEnabled, setDiscountEnabled] = useState(false);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(renewMembershipSchema),
    defaultValues: { membershipId, planId },
  });

  const mutation = trpc.memberships.renew.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: clientId });
      await utils.memberships.list.invalidate();
      toast.success('Membresía renovada.');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = handleSubmit((values) => {
    mutation.mutate(
      discountEnabled ? values : { ...values, discountType: undefined, discountPercent: undefined },
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Renovar membresía</DialogTitle>
          <DialogDescription>Extiende la membresía con el plan elegido.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field label="Plan" htmlFor="planId" error={errors.planId?.message}>
            <Controller
              control={control}
              name="planId"
              render={({ field }) => (
                <PlanSelect plans={plans} value={field.value} onChange={field.onChange} />
              )}
            />
          </Field>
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
                  <Field label="Tipo" htmlFor="discountType" error={errors.discountType?.message}>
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
              {mutation.isPending ? 'Renovando…' : 'Renovar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FreezeDialog({
  membershipId,
  remainingDays,
  clientId,
  open,
  onOpenChange,
}: {
  membershipId: string;
  remainingDays: number;
  clientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(freezeMembershipSchema),
    defaultValues: { membershipId, days: 1 },
  });

  const mutation = trpc.memberships.freeze.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: clientId });
      await utils.memberships.list.invalidate();
      toast.success('Membresía congelada.');
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Congelar membresía</DialogTitle>
          <DialogDescription>
            Extiende el vencimiento por los días congelados. Te quedan {Math.max(0, remainingDays)}{' '}
            de {MAX_FREEZE_DAYS_PER_PERIOD} días este período.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <Field label="Días a congelar" htmlFor="days" error={errors.days?.message}>
            <Input
              id="days"
              type="number"
              min={1}
              max={Math.max(1, remainingDays)}
              {...register('days', { valueAsNumber: true })}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Congelando…' : 'Congelar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CancelAction({ membershipId, clientId }: { membershipId: string; clientId: string }) {
  const utils = trpc.useUtils();
  const mutation = trpc.memberships.cancel.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: clientId });
      await utils.memberships.list.invalidate();
      toast.success('Membresía anulada.');
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Ban className="h-4 w-4" aria-hidden />
          Anular
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Anular la membresía?</AlertDialogTitle>
          <AlertDialogDescription>
            La membresía quedará anulada. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate({ membershipId })}>
            Anular membresía
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
