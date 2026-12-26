import { useState } from 'react';
import { AlertTriangle, CalendarClock, MessageCircle, UserX } from 'lucide-react';
import {
  MESSAGE_STATUS_LABELS,
  MESSAGE_STATUSES,
  MESSAGE_TYPE_LABELS,
  MESSAGE_TYPES,
} from '@crm-gym/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toaster';
import { formatDate, formatDateTime } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import type { RouterOutputs } from '@/features/auth/auth-types';

type ContactList = RouterOutputs['communication']['contactList'];
type ContactItem = ContactList['upcoming'][number];

export function CommunicationPage() {
  const can = useCan();
  const canSettings = can('settings:read');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Comunicación"
        description="Contacto por WhatsApp, seguimiento de envíos automáticos y configuración."
      />
      <Tabs defaultValue="contact">
        <TabsList>
          <TabsTrigger value="contact">Contacto</TabsTrigger>
          <TabsTrigger value="tracking">Envíos</TabsTrigger>
          {canSettings && <TabsTrigger value="settings">Configuración</TabsTrigger>}
        </TabsList>
        <TabsContent value="contact">
          <ContactTab />
        </TabsContent>
        <TabsContent value="tracking">
          <TrackingTab />
        </TabsContent>
        {canSettings && (
          <TabsContent value="settings">
            <SettingsTab canUpdate={can('settings:update')} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

// --- Contacto (wa.me) --------------------------------------------------------

function ContactTab() {
  const { data, isLoading } = trpc.communication.contactList.useQuery();
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <ContactColumn
        title="Por vencer"
        description="Membresías que vencen pronto."
        icon={CalendarClock}
        items={data.upcoming}
      />
      <ContactColumn
        title="Morosos"
        description="Vencidas o en gracia."
        icon={AlertTriangle}
        items={data.overdue}
      />
      <ContactColumn
        title="Riesgo de abandono"
        description="Sin asistir hace días."
        icon={UserX}
        items={data.atRisk}
        showDaysSinceLast
      />
    </div>
  );
}

function ContactColumn({
  title,
  description,
  icon: Icon,
  items,
  showDaysSinceLast,
}: {
  title: string;
  description: string;
  icon: typeof CalendarClock;
  items: ContactItem[];
  showDaysSinceLast?: boolean;
}) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="h-4 w-4" aria-hidden />
          {title}
          <span className="ml-auto rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-xs font-normal">
            {items.length}
          </span>
        </CardTitle>
        <p className="text-sm text-[var(--color-muted-foreground)]">{description}</p>
      </CardHeader>
      <CardContent className="flex-1">
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-muted-foreground)]">
            No hay clientes en esta lista.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--color-border)]">
            {items.map((item) => (
              <li key={item.clientId} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.clientName}</p>
                  <p className="truncate text-xs text-[var(--color-muted-foreground)]">
                    {item.planName} · vence {formatDate(item.endDate)}
                    {showDaysSinceLast && item.daysSinceLastAttendance != null
                      ? ` · ${item.daysSinceLastAttendance}d sin asistir`
                      : ''}
                  </p>
                </div>
                {item.waMeUrl ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={item.waMeUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      WhatsApp
                    </a>
                  </Button>
                ) : (
                  <span className="shrink-0 text-xs text-[var(--color-muted-foreground)]">
                    Sin teléfono
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// --- Seguimiento de envíos ---------------------------------------------------

function TrackingTab() {
  const { data, isLoading } = trpc.communication.tracking.useQuery({});
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Resumen por tipo y estado</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
              <tr>
                <th className="px-3 py-2 font-medium">Tipo</th>
                {MESSAGE_STATUSES.map((status) => (
                  <th key={status} className="px-3 py-2 font-medium">
                    {MESSAGE_STATUS_LABELS[status]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MESSAGE_TYPES.map((type) => (
                <tr key={type} className="border-t border-[var(--color-border)]">
                  <td className="px-3 py-2 font-medium">{MESSAGE_TYPE_LABELS[type]}</td>
                  {MESSAGE_STATUSES.map((status) => (
                    <td key={status} className="px-3 py-2">
                      {data.byTypeStatus[type][status]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Envíos recientes</CardTitle>
        </CardHeader>
        <CardContent>
          {data.recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--color-muted-foreground)]">
              Aún no hay envíos registrados.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--color-border)]">
              {data.recent.map((message) => (
                <li key={message.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {MESSAGE_TYPE_LABELS[message.type]}
                      {message.clientName ? ` · ${message.clientName}` : ''}
                    </p>
                    <p className="truncate text-xs text-[var(--color-muted-foreground)]">
                      {formatDateTime(message.createdAt)}
                      {message.error ? ` · ${message.error}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={message.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const STATUS_VARIANTS: Record<
  (typeof MESSAGE_STATUSES)[number],
  'success' | 'danger' | 'muted' | 'info'
> = {
  SENT: 'success',
  FAILED: 'danger',
  SKIPPED: 'muted',
  PENDING: 'info',
};

function StatusBadge({ status }: { status: (typeof MESSAGE_STATUSES)[number] }) {
  return <Badge variant={STATUS_VARIANTS[status]}>{MESSAGE_STATUS_LABELS[status]}</Badge>;
}

// --- Configuración de mensajería ---------------------------------------------

function SettingsTab({ canUpdate }: { canUpdate: boolean }) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.communication.getSettings.useQuery();
  const update = trpc.communication.updateSettings.useMutation({
    onSuccess: () => {
      toast.success('Configuración guardada.');
      void utils.communication.getSettings.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const [form, setForm] = useState<{
    whatsappEnabled: boolean;
    whatsappPhoneNumberId: string;
    whatsappAccessToken: string;
    reminderEnabled: boolean;
    reminderOffsetsDays: string;
    welcomeEnabled: boolean;
    paymentConfirmationEnabled: boolean;
  } | null>(null);

  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;

  const state = form ?? {
    whatsappEnabled: data.whatsappEnabled,
    whatsappPhoneNumberId: data.whatsappPhoneNumberId ?? '',
    whatsappAccessToken: '',
    reminderEnabled: data.reminderEnabled,
    reminderOffsetsDays: data.reminderOffsetsDays.join(', '),
    welcomeEnabled: data.welcomeEnabled,
    paymentConfirmationEnabled: data.paymentConfirmationEnabled,
  };
  const set = <K extends keyof typeof state>(key: K, value: (typeof state)[K]) =>
    setForm({ ...state, [key]: value });

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const offsets = state.reminderOffsetsDays
      .split(',')
      .map((part) => Number.parseInt(part.trim(), 10))
      .filter((n) => Number.isInteger(n) && n >= 0);
    update.mutate({
      whatsappEnabled: state.whatsappEnabled,
      whatsappPhoneNumberId: state.whatsappPhoneNumberId.trim() || undefined,
      whatsappAccessToken: state.whatsappAccessToken.trim() || undefined,
      reminderEnabled: state.reminderEnabled,
      reminderOffsetsDays: offsets,
      welcomeEnabled: state.welcomeEnabled,
      paymentConfirmationEnabled: state.paymentConfirmationEnabled,
    });
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="text-base">Configuración de WhatsApp</CardTitle>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Sin credenciales configuradas, los mensajes se registran en modo prueba (no se envían).
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <Toggle
            label="WhatsApp habilitado"
            checked={state.whatsappEnabled}
            disabled={!canUpdate}
            onChange={(v) => set('whatsappEnabled', v)}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="phoneNumberId">Phone Number ID (Meta)</Label>
            <Input
              id="phoneNumberId"
              value={state.whatsappPhoneNumberId}
              disabled={!canUpdate}
              onChange={(e) => set('whatsappPhoneNumberId', e.target.value)}
              placeholder="Opcional (Fase 5)"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="accessToken">Access Token (Meta)</Label>
            <Input
              id="accessToken"
              type="password"
              value={state.whatsappAccessToken}
              disabled={!canUpdate}
              onChange={(e) => set('whatsappAccessToken', e.target.value)}
              placeholder={data.whatsappConfigured ? '•••••• (configurado)' : 'Opcional (Fase 5)'}
            />
            <p className="text-xs text-[var(--color-muted-foreground)]">
              Déjalo vacío para conservar el token guardado.
            </p>
          </div>
          <Toggle
            label="Enviar bienvenida al registrar"
            checked={state.welcomeEnabled}
            disabled={!canUpdate}
            onChange={(v) => set('welcomeEnabled', v)}
          />
          <Toggle
            label="Enviar confirmación de pago"
            checked={state.paymentConfirmationEnabled}
            disabled={!canUpdate}
            onChange={(v) => set('paymentConfirmationEnabled', v)}
          />
          <Toggle
            label="Enviar recordatorios de vencimiento"
            checked={state.reminderEnabled}
            disabled={!canUpdate}
            onChange={(v) => set('reminderEnabled', v)}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="offsets">Días de recordatorio (antes del vencimiento)</Label>
            <Input
              id="offsets"
              value={state.reminderOffsetsDays}
              disabled={!canUpdate}
              onChange={(e) => set('reminderOffsetsDays', e.target.value)}
              placeholder="7, 1"
            />
            <p className="text-xs text-[var(--color-muted-foreground)]">
              Lista separada por comas (p. ej. 7, 1). Máximo 5.
            </p>
          </div>
          {canUpdate && (
            <div>
              <Button type="submit" disabled={update.isPending}>
                {update.isPending ? 'Guardando…' : 'Guardar configuración'}
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-[var(--color-border)]"
      />
      {label}
    </label>
  );
}
