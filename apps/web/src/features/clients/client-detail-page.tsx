import { useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { DISCOUNT_TYPE_LABELS, documentTypeLabel, membershipStatusLabel } from '@crm-gym/shared';
import { ArrowLeft, Pencil, RotateCcw, UserX } from 'lucide-react';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { QrCode } from '@/components/ui/qr-code';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toaster';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import { MembershipActions } from '@/features/memberships/membership-actions';
import { StateBadge } from '@/features/memberships/state-badge';
import { ClientForm } from './client-form';

export function ClientDetailPage() {
  const { clientId } = useParams({ from: '/_authed/clients/$clientId' });
  const can = useCan();
  const [editOpen, setEditOpen] = useState(false);
  const {
    data: client,
    isLoading,
    isError,
    error,
  } = trpc.clients.getById.useQuery({ id: clientId });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !client) {
    return (
      <div className="flex flex-col gap-4">
        <Link to="/clients" className="inline-flex items-center gap-1 text-sm underline">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Volver
        </Link>
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {error?.message ?? 'No se encontró el cliente.'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          to="/clients"
          className="mb-3 inline-flex items-center gap-1 text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Clientes
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {client.firstName} {client.lastName}
            </h1>
            <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
              {documentTypeLabel(client.documentType)} {client.documentNumber}
              {!client.isActive && ' · Inactivo'}
            </p>
          </div>
          <div className="flex gap-2">
            {can('client:update') && (
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" aria-hidden />
                Editar
              </Button>
            )}
            {can('client:delete') &&
              (client.isActive ? (
                <DeactivateClient clientId={client.id} />
              ) : (
                <ReactivateClient clientId={client.id} />
              ))}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <Card>
          <CardHeader>
            <CardTitle>Datos de contacto</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              <Detail label="Teléfono" value={client.phone ?? '—'} />
              <Detail label="Correo" value={client.email ?? '—'} />
              <Detail
                label="Fecha de nacimiento"
                value={client.birthDate ? formatDate(client.birthDate) : '—'}
              />
              <Detail label="Registrado" value={formatDate(client.createdAt)} />
            </dl>
          </CardContent>
        </Card>

        <Card className="flex items-center justify-center p-6">
          <QrCode value={client.accessCode} label="Código de acceso" />
        </Card>
      </div>

      <div>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">Membresía</h2>
          <MembershipActions client={client} />
        </div>

        <Tabs defaultValue="current">
          <TabsList>
            <TabsTrigger value="current">Actual</TabsTrigger>
            <TabsTrigger value="history">Historial</TabsTrigger>
          </TabsList>

          <TabsContent value="current">
            {client.currentMembership ? (
              <Card>
                <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">{client.currentMembership.planName}</p>
                    <p className="text-sm text-[var(--color-muted-foreground)]">
                      {formatDate(client.currentMembership.startDate)} —{' '}
                      {formatDate(client.currentMembership.endDate)} ·{' '}
                      {formatCurrency(client.currentMembership.priceAgreed)}
                    </p>
                  </div>
                  <StateBadge state={client.currentMembership.state} />
                </CardContent>
              </Card>
            ) : (
              <p className="py-8 text-center text-sm text-[var(--color-muted-foreground)]">
                Este cliente no tiene una membresía vigente.
              </p>
            )}
          </TabsContent>

          <TabsContent value="history">
            {client.memberships.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--color-muted-foreground)]">
                Sin membresías registradas.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Historial de membresías</caption>
                  <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Plan
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Vigencia
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Precio
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Descuento
                      </th>
                      <th scope="col" className="px-4 py-3 font-medium">
                        Estado
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {client.memberships.map((m) => (
                      <tr
                        key={m.id}
                        className="border-b border-[var(--color-border)] last:border-0"
                      >
                        <td className="px-4 py-3">{m.planName}</td>
                        <td className="px-4 py-3 text-[var(--color-muted-foreground)]">
                          {formatDate(m.startDate)} — {formatDate(m.endDate)}
                        </td>
                        <td className="px-4 py-3">{formatCurrency(m.priceAgreed)}</td>
                        <td className="px-4 py-3 text-[var(--color-muted-foreground)]">
                          {m.discountType
                            ? `${DISCOUNT_TYPE_LABELS[m.discountType]} (${m.discountPercent ?? 0}%)`
                            : '—'}
                        </td>
                        <td className="px-4 py-3">{membershipStatusLabel(m.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <ClientActivity clientId={client.id} />

      <ClientForm open={editOpen} onOpenChange={setEditOpen} client={client} />
    </div>
  );
}

function DeactivateClient({ clientId }: { clientId: string }) {
  const utils = trpc.useUtils();
  const mutation = trpc.clients.remove.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: clientId });
      await utils.clients.list.invalidate();
      toast.success('Cliente desactivado.');
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline">
          <UserX className="h-4 w-4" aria-hidden />
          Desactivar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Desactivar al cliente?</AlertDialogTitle>
          <AlertDialogDescription>
            Dejará de aparecer en los listados, pero su historial se conserva. Puedes reactivarlo
            cuando quieras.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate({ id: clientId })}>
            Desactivar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ReactivateClient({ clientId }: { clientId: string }) {
  const utils = trpc.useUtils();
  const mutation = trpc.clients.reactivate.useMutation({
    onSuccess: async () => {
      await utils.clients.getById.invalidate({ id: clientId });
      await utils.clients.list.invalidate();
      toast.success('Cliente reactivado.');
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Button
      variant="outline"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate({ id: clientId })}
    >
      <RotateCcw className="h-4 w-4" aria-hidden />
      {mutation.isPending ? 'Reactivando…' : 'Reactivar'}
    </Button>
  );
}

function ClientActivity({ clientId }: { clientId: string }) {
  const can = useCan();
  const canPayments = can('payment:read');
  const canAttendance = can('access:read');
  if (!canPayments && !canAttendance) return null;

  return (
    <div>
      <h2 className="mb-4 text-lg font-semibold">Actividad</h2>
      <Tabs defaultValue={canPayments ? 'payments' : 'attendances'}>
        <TabsList>
          {canPayments && <TabsTrigger value="payments">Pagos</TabsTrigger>}
          {canAttendance && <TabsTrigger value="attendances">Asistencias</TabsTrigger>}
        </TabsList>
        {canPayments && (
          <TabsContent value="payments">
            <PaymentsHistory clientId={clientId} />
          </TabsContent>
        )}
        {canAttendance && (
          <TabsContent value="attendances">
            <AttendancesHistory clientId={clientId} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function PaymentsHistory({ clientId }: { clientId: string }) {
  const { data, isLoading } = trpc.payments.byClient.useQuery({ id: clientId });
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  const payments = data ?? [];
  if (payments.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--color-muted-foreground)]">
        Sin pagos registrados.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Historial de pagos</caption>
        <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              Recibo
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Fecha
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Concepto
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Medio
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Monto
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Estado
            </th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id} className="border-b border-[var(--color-border)] last:border-0">
              <td className="px-4 py-3">N.° {payment.receiptNumber}</td>
              <td className="px-4 py-3 text-[var(--color-muted-foreground)]">
                {formatDateTime(payment.createdAt)}
              </td>
              <td className="px-4 py-3">{payment.planName ?? '—'}</td>
              <td className="px-4 py-3">{payment.methodLabel}</td>
              <td className="px-4 py-3">{formatCurrency(payment.amount)}</td>
              <td className="px-4 py-3 text-[var(--color-muted-foreground)]">
                {payment.status === 'VOIDED' ? 'Anulado' : 'Registrado'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AttendancesHistory({ clientId }: { clientId: string }) {
  const { data, isLoading } = trpc.access.byClient.useQuery({ id: clientId });
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  const items = data ?? [];
  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--color-muted-foreground)]">
        Sin asistencias registradas.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Historial de asistencias</caption>
        <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              Fecha y hora
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Método
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Resultado
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-b border-[var(--color-border)] last:border-0">
              <td className="px-4 py-3">{formatDateTime(item.checkedInAt)}</td>
              <td className="px-4 py-3 text-[var(--color-muted-foreground)]">
                {item.method === 'QR' ? 'QR' : 'Manual'}
              </td>
              <td className="px-4 py-3">{item.resultLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
        {label}
      </dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}
