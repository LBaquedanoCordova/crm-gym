import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MAX_FREEZE_DAYS_PER_PERIOD, freezeMembershipSchema } from '@crm-gym/shared';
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
import { toast } from '@/components/ui/toaster';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import { CollectDialog } from '@/features/payments/collect-dialog';
import type { RouterOutputs } from '@/features/auth/auth-types';

type ClientDetail = RouterOutputs['clients']['getById'];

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
  const clientName = `${client.firstName} ${client.lastName}`;

  return (
    <div className="flex flex-wrap gap-2">
      {!hasActive && can('membership:assign') && (
        <>
          <Button size="sm" onClick={() => setAssignOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Cobrar y asignar
          </Button>
          <CollectDialog
            clientId={client.id}
            clientName={clientName}
            operation="ASSIGN"
            open={assignOpen}
            onOpenChange={setAssignOpen}
          />
        </>
      )}

      {hasActive && current && (
        <>
          {can('membership:renew') && (
            <>
              <Button size="sm" variant="outline" onClick={() => setRenewOpen(true)}>
                <RefreshCw className="h-4 w-4" aria-hidden />
                Cobrar y renovar
              </Button>
              <CollectDialog
                clientId={client.id}
                clientName={clientName}
                operation="RENEW"
                membershipId={current.id}
                defaultPlanId={current.planId}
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
