import { useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { DISCOUNT_TYPE_LABELS, documentTypeLabel, membershipStatusLabel } from '@crm-gym/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { QrCode } from '@/components/ui/qr-code';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatCurrency, formatDate } from '@/lib/format';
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
          {can('client:update') && (
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" aria-hidden />
              Editar
            </Button>
          )}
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

      <ClientForm open={editOpen} onOpenChange={setEditOpen} client={client} />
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
