import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AttendanceMethod } from '@crm-gym/shared';
import { CheckCircle2, QrCode, Search, UserCheck, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { toast } from '@/components/ui/toaster';
import { formatDate, formatTime } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/features/auth/auth-types';

type Candidate = RouterOutputs['access']['candidate'];

export function CheckinPage() {
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [method, setMethod] = useState<AttendanceMethod>('MANUAL');

  const onResolved = (next: Candidate, from: AttendanceMethod) => {
    setCandidate(next);
    setMethod(from);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ingreso"
        description="Valida la vigencia y registra la asistencia del cliente."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <AccessCodeForm onResolved={onResolved} />
        <ManualSearch onResolved={onResolved} />
      </div>

      {candidate && (
        <CandidateCard candidate={candidate} method={method} onDone={() => setCandidate(null)} />
      )}

      <RecentCheckins />
    </div>
  );
}

function AccessCodeForm({
  onResolved,
}: {
  onResolved: (candidate: Candidate, from: AttendanceMethod) => void;
}) {
  const utils = trpc.useUtils();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Enfoca el campo al montar para que el lector QR (teclado) escriba directo.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const accessCode = code.trim();
    if (!accessCode) return;
    setLoading(true);
    try {
      const candidate = await utils.access.lookup.fetch({ accessCode });
      onResolved(candidate, 'QR');
      setCode('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se encontró el código.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <QrCode className="h-4 w-4" aria-hidden />
          Código de acceso (QR)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <Field
            label="Escanea el carné o ingresa el código"
            htmlFor="accessCode"
            hint="El lector QR actúa como teclado: enfoca el campo y escanea, o escribe el código."
          >
            <Input
              id="accessCode"
              ref={inputRef}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={loading || code.trim().length === 0}>
              {loading ? 'Buscando…' : 'Validar'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ManualSearch({
  onResolved,
}: {
  onResolved: (candidate: Candidate, from: AttendanceMethod) => void;
}) {
  const utils = trpc.useUtils();
  const [query, setQuery] = useState('');
  const [resolving, setResolving] = useState(false);

  const search = trpc.clients.list.useQuery(
    { query: query.trim(), page: 1, pageSize: 5 },
    { enabled: query.trim().length >= 2 },
  );

  const pick = async (clientId: string) => {
    setResolving(true);
    try {
      const candidate = await utils.access.candidate.fetch({ id: clientId });
      onResolved(candidate, 'MANUAL');
      setQuery('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo validar el cliente.');
    } finally {
      setResolving(false);
    }
  };

  const results = search.data?.items ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Search className="h-4 w-4" aria-hidden />
          Búsqueda manual
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Field label="Nombre o documento" htmlFor="clientQuery">
          <Input
            id="clientQuery"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Al menos 2 caracteres"
            autoComplete="off"
          />
        </Field>
        <ul className="mt-3 flex flex-col gap-1">
          {results.map((client) => (
            <li key={client.id}>
              <button
                type="button"
                disabled={resolving}
                onClick={() => pick(client.id)}
                className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-[var(--color-muted)] disabled:opacity-50"
              >
                <span>
                  {client.firstName} {client.lastName}
                </span>
                <span className="text-xs text-[var(--color-muted-foreground)]">
                  {client.documentNumber}
                </span>
              </button>
            </li>
          ))}
          {query.trim().length >= 2 && !search.isFetching && results.length === 0 && (
            <li className="px-3 py-2 text-sm text-[var(--color-muted-foreground)]">
              Sin resultados.
            </li>
          )}
        </ul>
      </CardContent>
    </Card>
  );
}

// Colores semánticos del design system (coherentes con Badge/StateBadge); el
// warning usa su foreground en claro para mantener contraste AA. El color nunca
// es el único indicador: cada resultado lleva icono + texto.
const RESULT_STYLE: Record<string, { border: string; icon: typeof CheckCircle2; tone: string }> = {
  ALLOWED: {
    border: 'border-[var(--color-success)]',
    icon: CheckCircle2,
    tone: 'text-[var(--color-success)]',
  },
  GRACE: {
    border: 'border-[var(--color-warning)]',
    icon: UserCheck,
    tone: 'text-[var(--color-warning-foreground)] dark:text-[var(--color-warning)]',
  },
  DENIED: {
    border: 'border-[var(--color-destructive)]',
    icon: XCircle,
    tone: 'text-[var(--color-destructive)]',
  },
};

function CandidateCard({
  candidate,
  method,
  onDone,
}: {
  candidate: Candidate;
  method: AttendanceMethod;
  onDone: () => void;
}) {
  const utils = trpc.useUtils();
  const { client, membership, decision } = candidate;
  const style = RESULT_STYLE[decision.result] ?? RESULT_STYLE.DENIED;
  const Icon = style.icon;

  const checkin = trpc.access.checkin.useMutation({
    onSuccess: async (result) => {
      await utils.access.recent.invalidate();
      toast.success(`Ingreso registrado (${result.attendance.resultLabel}).`);
      onDone();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Card className={style.border}>
      <CardContent className="flex flex-col gap-4 py-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-lg font-semibold">
              {client.firstName} {client.lastName}
            </p>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              {client.documentType} {client.documentNumber}
            </p>
          </div>
          <span className={`flex items-center gap-2 text-sm font-medium ${style.tone}`}>
            <Icon className="h-5 w-5" aria-hidden />
            {decision.result === 'ALLOWED'
              ? 'Acceso permitido'
              : decision.result === 'GRACE'
                ? 'En período de gracia'
                : 'Acceso denegado'}
          </span>
        </div>

        <div className="rounded-md bg-[var(--color-muted)] px-3 py-2 text-sm">
          <p>{decision.message}</p>
          {membership && (
            <p className="mt-1 text-[var(--color-muted-foreground)]">
              Plan {membership.planName} · vence {formatDate(membership.endDate)}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" onClick={onDone}>
            Cancelar
          </Button>
          <Button
            onClick={() => checkin.mutate({ clientId: client.id, method })}
            disabled={checkin.isPending}
          >
            {checkin.isPending
              ? 'Registrando…'
              : decision.result === 'DENIED'
                ? 'Registrar intento'
                : 'Registrar ingreso'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function RecentCheckins() {
  const { data } = trpc.access.recent.useQuery();
  const items = data ?? [];
  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Ingresos de hoy</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Ingresos de hoy</caption>
            <thead className="border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-muted-foreground)]">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Hora
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Cliente
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Documento
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Resultado
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="px-3 py-2 text-[var(--color-muted-foreground)]">
                    {formatTime(item.checkedInAt)}
                  </td>
                  <td className="px-3 py-2">{item.clientName}</td>
                  <td className="px-3 py-2">{item.documentNumber}</td>
                  <td className="px-3 py-2">{item.resultLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
