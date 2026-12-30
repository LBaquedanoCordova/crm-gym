import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  closeCashSchema,
  openCashSchema,
  registerExpenseSchema,
} from '@crm-gym/shared';
import { Ban, DoorClosed, DoorOpen, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toaster';
import { formatCurrency, formatDateTime, formatTime } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import type { RouterOutputs } from '@/features/auth/auth-types';

type CurrentCash = NonNullable<RouterOutputs['cash']['current']>;
type CashPayment = CurrentCash['payments'][number];

export function CashPage() {
  const { data: current, isLoading } = trpc.cash.current.useQuery();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Caja" description="Apertura, cobros, egresos y cierre del turno." />
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : current ? (
        <OpenSession current={current} />
      ) : (
        <ClosedState />
      )}
      <CashHistory />
    </div>
  );
}

function ClosedState() {
  const can = useCan();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <p className="text-sm text-[var(--color-muted-foreground)]">
          No hay una caja abierta. Ábrela con el monto inicial para registrar cobros y egresos.
        </p>
        {can('cash:open') && (
          <>
            <Button onClick={() => setOpen(true)}>
              <DoorOpen className="h-4 w-4" aria-hidden />
              Abrir caja
            </Button>
            <OpenCashDialog open={open} onOpenChange={setOpen} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function OpenSession({ current }: { current: CurrentCash }) {
  const can = useCan();
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const { session, summary, payments, expenses } = current;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Caja abierta el {formatDateTime(session.openedAt)}
          {session.openedByName ? ` por ${session.openedByName}` : ''}.
        </p>
        <div className="flex gap-2">
          {can('cash:expense') && (
            <Button variant="outline" onClick={() => setExpenseOpen(true)}>
              <Minus className="h-4 w-4" aria-hidden />
              Registrar egreso
            </Button>
          )}
          {can('cash:close') && (
            <Button onClick={() => setCloseOpen(true)}>
              <DoorClosed className="h-4 w-4" aria-hidden />
              Cerrar caja
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryTile label="Monto de apertura" value={summary.openingAmount} />
        <SummaryTile label="Cobrado (total)" value={summary.totalCollected} />
        <SummaryTile label="Egresos" value={summary.totalExpenses} />
        <SummaryTile label="Efectivo esperado" value={summary.expectedCash} highlight />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {PAYMENT_METHODS.map((method) => (
          <Card key={method}>
            <CardContent className="py-4">
              <p className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
                {PAYMENT_METHOD_LABELS[method]}
              </p>
              <p className="mt-1 text-lg font-semibold">
                {formatCurrency(summary.totalsByMethod[method])}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <PaymentsTable payments={payments} />
      <ExpensesTable expenses={expenses} />

      <ExpenseDialog open={expenseOpen} onOpenChange={setExpenseOpen} />
      <CloseCashDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        expectedCash={summary.expectedCash}
      />
    </div>
  );
}

function SummaryTile({
  label,
  value,
  highlight,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <Card className={highlight ? 'border-[var(--color-primary)]' : undefined}>
      <CardContent className="py-4">
        <p className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
          {label}
        </p>
        <p className="mt-1 text-xl font-semibold">{formatCurrency(value)}</p>
      </CardContent>
    </Card>
  );
}

function PaymentsTable({ payments }: { payments: CashPayment[] }) {
  const can = useCan();
  const canVoidAny = can('payment:void') || can('product:update');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Cobros del turno</CardTitle>
      </CardHeader>
      <CardContent>
        {payments.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-muted-foreground)]">
            Aún no hay cobros en este turno.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Cobros del turno</caption>
              <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Recibo
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Hora
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Cliente
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Concepto
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Cobró
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Medio
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Monto
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Estado
                  </th>
                  {canVoidAny && <th scope="col" className="px-3 py-2 font-medium" />}
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr
                    key={payment.id}
                    className="border-b border-[var(--color-border)] last:border-0"
                  >
                    <td className="px-3 py-2">N.° {payment.receiptNumber}</td>
                    <td className="px-3 py-2 text-[var(--color-muted-foreground)]">
                      {formatTime(payment.createdAt)}
                    </td>
                    <td className="px-3 py-2">{payment.clientName ?? '—'}</td>
                    <td className="px-3 py-2 text-[var(--color-muted-foreground)]">
                      {payment.conceptLabel}
                    </td>
                    <td className="px-3 py-2 text-[var(--color-muted-foreground)]">
                      {payment.collectedByName ?? '—'}
                    </td>
                    <td className="px-3 py-2">{payment.methodLabel}</td>
                    <td className="px-3 py-2">{formatCurrency(payment.amount)}</td>
                    <td className="px-3 py-2">
                      {payment.status === 'VOIDED' ? (
                        <Badge variant="muted">Anulado</Badge>
                      ) : (
                        <Badge variant="success">Registrado</Badge>
                      )}
                    </td>
                    {canVoidAny && (
                      <td className="px-3 py-2 text-right">
                        {payment.status !== 'VOIDED' && <VoidMovementButton payment={payment} />}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ExpensesTable({ expenses }: { expenses: CurrentCash['expenses'] }) {
  if (expenses.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Egresos del turno</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Egresos del turno</caption>
            <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Hora
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Motivo
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Monto
                </th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr
                  key={expense.id}
                  className="border-b border-[var(--color-border)] last:border-0"
                >
                  <td className="px-3 py-2 text-[var(--color-muted-foreground)]">
                    {formatTime(expense.createdAt)}
                  </td>
                  <td className="px-3 py-2">{expense.reason}</td>
                  <td className="px-3 py-2">{formatCurrency(expense.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function OpenCashDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(openCashSchema), defaultValues: { openingAmount: 0 } });

  const mutation = trpc.cash.open.useMutation({
    onSuccess: async () => {
      await utils.cash.current.invalidate();
      toast.success('Caja abierta.');
      onOpenChange(false);
      reset();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Abrir caja</DialogTitle>
          <DialogDescription>Registra el monto inicial en efectivo del turno.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <Field
            label="Monto de apertura (S/)"
            htmlFor="openingAmount"
            error={errors.openingAmount?.message}
          >
            <Input
              id="openingAmount"
              type="number"
              min={0}
              step="0.01"
              {...register('openingAmount', { valueAsNumber: true })}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Abriendo…' : 'Abrir caja'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExpenseDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerExpenseSchema),
    defaultValues: { amount: 0, reason: '' },
  });

  const mutation = trpc.cash.expense.useMutation({
    onSuccess: async () => {
      await utils.cash.current.invalidate();
      toast.success('Egreso registrado.');
      onOpenChange(false);
      reset();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar egreso</DialogTitle>
          <DialogDescription>Salida de efectivo del turno (p. ej. una compra).</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <Field label="Monto (S/)" htmlFor="amount" error={errors.amount?.message}>
            <Input
              id="amount"
              type="number"
              min={0}
              step="0.01"
              {...register('amount', { valueAsNumber: true })}
            />
          </Field>
          <Field label="Motivo" htmlFor="reason" error={errors.reason?.message}>
            <Input id="reason" {...register('reason')} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Registrando…' : 'Registrar egreso'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CloseCashDialog({
  open,
  onOpenChange,
  expectedCash,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expectedCash: number;
}) {
  const utils = trpc.useUtils();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(closeCashSchema), defaultValues: { countedCashAmount: 0 } });

  const mutation = trpc.cash.close.useMutation({
    onSuccess: async (session) => {
      await Promise.all([utils.cash.current.invalidate(), utils.cash.history.invalidate()]);
      const diff = session.difference ?? 0;
      toast.success(
        diff === 0
          ? 'Caja cerrada. El arqueo cuadra.'
          : `Caja cerrada. Diferencia: ${formatCurrency(diff)}.`,
      );
      onOpenChange(false);
      reset();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cerrar caja</DialogTitle>
          <DialogDescription>
            Efectivo esperado en caja: <strong>{formatCurrency(expectedCash)}</strong>. Cuenta el
            efectivo físico e ingrésalo para el arqueo.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="flex flex-col gap-4"
        >
          <Field
            label="Efectivo contado (S/)"
            htmlFor="countedCashAmount"
            error={errors.countedCashAmount?.message}
          >
            <Input
              id="countedCashAmount"
              type="number"
              min={0}
              step="0.01"
              {...register('countedCashAmount', { valueAsNumber: true })}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Cerrando…' : 'Cerrar y arquear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const voidReasonSchema = z.object({ reason: z.string().trim().min(3).max(200) });

/**
 * Anula un movimiento del turno. El destino depende del tipo de pago: las ventas de
 * productos (kind=PRODUCT) se anulan por inventory.void (restaura stock) y las membresías
 * por payments.void. Ambos comparten el mismo diálogo de motivo.
 */
function VoidMovementButton({ payment }: { payment: CashPayment }) {
  const can = useCan();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const isProductSale = payment.kind === 'PRODUCT';
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(voidReasonSchema), defaultValues: { reason: '' } });

  const onSuccess = async () => {
    await Promise.all([
      utils.cash.current.invalidate(),
      isProductSale ? utils.inventory.products.list.invalidate() : Promise.resolve(),
      // La anulación puede cancelar una boleta (PENDING/FAILED → VOIDED): refresca Facturación.
      utils.billing.invoices.list.invalidate(),
    ]);
    toast.success(isProductSale ? 'Venta anulada.' : 'Pago anulado.');
    setOpen(false);
    reset();
  };
  const onError = (error: { message: string }) => toast.error(error.message);

  const voidPayment = trpc.payments.void.useMutation({ onSuccess, onError });
  const voidSale = trpc.inventory.void.useMutation({ onSuccess, onError });
  const mutation = isProductSale ? voidSale : voidPayment;

  // Cada tipo exige su propio permiso: ventas → product:update, membresías → payment:void.
  if (isProductSale ? !can('product:update') : !can('payment:void')) return null;

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Ban className="h-4 w-4" aria-hidden />
        Anular
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isProductSale ? 'Anular venta' : 'Anular pago'}</DialogTitle>
            <DialogDescription>
              {isProductSale
                ? 'Anular es una corrección auditada: la venta deja de contar en el arqueo y el stock vendido se devuelve al inventario. No reembolsa dinero ni genera un egreso.'
                : 'Anular es una corrección auditada: el pago deja de contar en el arqueo. No devuelve dinero ni genera un egreso.'}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleSubmit((values) =>
              mutation.mutate({ paymentId: payment.id, reason: values.reason }),
            )}
            noValidate
            className="flex flex-col gap-4"
          >
            <Field label="Motivo de la anulación" htmlFor="reason" error={errors.reason?.message}>
              <Input id="reason" {...register('reason')} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? 'Anulando…' : isProductSale ? 'Anular venta' : 'Anular pago'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CashHistory() {
  const { data } = trpc.cash.history.useQuery({ page: 1, pageSize: 10 });
  const sessions = data?.items ?? [];
  if (sessions.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Turnos anteriores</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Historial de turnos de caja</caption>
            <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Cierre
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Apertura
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Esperado
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Contado
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Diferencia
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Cerró
                </th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => (
                <tr
                  key={session.id}
                  className="border-b border-[var(--color-border)] last:border-0"
                >
                  <td className="px-3 py-2">
                    {session.closedAt ? formatDateTime(session.closedAt) : '—'}
                  </td>
                  <td className="px-3 py-2">{formatCurrency(session.openingAmount)}</td>
                  <td className="px-3 py-2">
                    {session.expectedCashAmount != null
                      ? formatCurrency(session.expectedCashAmount)
                      : '—'}
                  </td>
                  <td className="px-3 py-2">
                    {session.countedCashAmount != null
                      ? formatCurrency(session.countedCashAmount)
                      : '—'}
                  </td>
                  <td className="px-3 py-2">
                    {session.difference != null ? formatCurrency(session.difference) : '—'}
                  </td>
                  <td className="px-3 py-2 text-[var(--color-muted-foreground)]">
                    {session.closedByName ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
