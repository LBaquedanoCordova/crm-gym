import { useState } from 'react';
import {
  MEMBERSHIP_PLAN_KIND_LABELS,
  type MembershipPlanKind,
} from '@crm-gym/shared';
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { toast } from '@/components/ui/toaster';
import { PlanForm } from './plan-form';
import type { RouterOutputs } from '@/features/auth/auth-types';

type Plan = RouterOutputs['plans']['list'][number];

export function PlansPage() {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | undefined>(undefined);
  const [toDelete, setToDelete] = useState<Plan | null>(null);
  const utils = trpc.useUtils();

  const { data, isLoading, isError, error } = trpc.plans.list.useQuery();

  const removeMutation = trpc.plans.remove.useMutation({
    onSuccess: async () => {
      await utils.plans.list.invalidate();
      toast.success('Plan eliminado.');
      setToDelete(null);
    },
    onError: (err) => {
      toast.error(err.message);
      setToDelete(null);
    },
  });

  const openCreate = () => {
    setEditing(undefined);
    setFormOpen(true);
  };
  const openEdit = (plan: Plan) => {
    setEditing(plan);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Planes"
        description="Catálogo de planes y precios configurables del gimnasio."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden />
            Nuevo plan
          </Button>
        }
      />

      {isError ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error.message}
        </p>
      ) : isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : data && data.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--color-muted-foreground)]">
          Aún no hay planes. Crea el primero.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data?.map((plan) => (
            <div
              key={plan.id}
              className="flex flex-col gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold">{plan.name}</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">
                    {MEMBERSHIP_PLAN_KIND_LABELS[plan.kind as MembershipPlanKind]} ·{' '}
                    {plan.durationDays} día{plan.durationDays === 1 ? '' : 's'}
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" aria-label={`Acciones de ${plan.name}`}>
                      <MoreHorizontal className="h-4 w-4" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => openEdit(plan)}>Editar</DropdownMenuItem>
                    <DropdownMenuItem destructive onSelect={() => setToDelete(plan)}>
                      Eliminar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-lg font-semibold">{formatCurrency(plan.price)}</span>
                {plan.isActive ? (
                  <Badge variant="success">Activo</Badge>
                ) : (
                  <Badge variant="muted">Inactivo</Badge>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <PlanForm open={formOpen} onOpenChange={setFormOpen} plan={editing} />

      <AlertDialog open={toDelete != null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el plan?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará «{toDelete?.name}». Si tiene membresías asociadas, no podrá eliminarse.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => toDelete && removeMutation.mutate({ id: toDelete.id })}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
