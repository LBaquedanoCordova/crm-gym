import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import {
  EXPORT_FORMATS,
  EXPORT_FORMAT_LABELS,
  REPORT_GROUP_BY,
  REPORT_GROUP_BY_LABELS,
  type ExportFormat,
  type ReportGroupBy,
  type ReportType,
} from '@crm-gym/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toaster';
import { formatCurrency, formatDate, WEEKDAY_LABELS } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import type { RouterOutputs } from '@/features/auth/auth-types';

interface Range {
  // Fecha-calendario YYYY-MM-DD (date-only). El backend la resuelve a los límites
  // de día de Lima, evitando desfases por la zona del navegador.
  from?: string;
  to?: string;
}

export function ReportsPage() {
  const can = useCan();
  const financial = can('report:financial');
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');

  const range: Range = {
    from: fromText || undefined,
    to: toText || undefined,
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Reportes" description="Indicadores del negocio con filtro por fechas." />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-4 py-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="from">Desde</Label>
            <Input
              id="from"
              type="date"
              value={fromText}
              onChange={(e) => setFromText(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="to">Hasta</Label>
            <Input id="to" type="date" value={toText} onChange={(e) => setToText(e.target.value)} />
          </div>
          <p className="text-xs text-[var(--color-muted-foreground)]">
            Sin rango: últimos 30 días.
          </p>
        </CardContent>
      </Card>

      <Tabs defaultValue={financial ? 'revenue' : 'clients'}>
        <TabsList className="flex-wrap">
          {financial && <TabsTrigger value="revenue">Ingresos</TabsTrigger>}
          <TabsTrigger value="clients">Clientes</TabsTrigger>
          <TabsTrigger value="delinquency">Morosidad</TabsTrigger>
          <TabsTrigger value="attendance">Asistencia</TabsTrigger>
          <TabsTrigger value="retention">Retención</TabsTrigger>
          {financial && <TabsTrigger value="cash">Caja</TabsTrigger>}
        </TabsList>

        {financial && (
          <TabsContent value="revenue">
            <RevenueTab range={range} />
          </TabsContent>
        )}
        <TabsContent value="clients">
          <ClientsTab range={range} />
        </TabsContent>
        <TabsContent value="delinquency">
          <DelinquencyTab />
        </TabsContent>
        <TabsContent value="attendance">
          <AttendanceTab range={range} />
        </TabsContent>
        <TabsContent value="retention">
          <RetentionTab range={range} />
        </TabsContent>
        {financial && (
          <TabsContent value="cash">
            <CashTab range={range} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

// --- Exportación -------------------------------------------------------------

function downloadBase64(file: { filename: string; mimeType: string; base64: string }): void {
  const binary = atob(file.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ExportButtons({
  type,
  range,
  groupBy,
}: {
  type: ReportType;
  range: Range;
  groupBy?: ReportGroupBy;
}) {
  const can = useCan();
  const exportReport = trpc.reports.export.useMutation({
    onSuccess: (file) => downloadBase64(file),
    onError: (error) => toast.error(error.message),
  });
  // La exportación requiere `report:export` (recepción no exporta): sin el permiso
  // no se muestran los botones (el servidor además revalida).
  if (!can('report:export')) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {EXPORT_FORMATS.map((format: ExportFormat) => (
        <Button
          key={format}
          size="sm"
          variant="outline"
          disabled={exportReport.isPending}
          onClick={() => exportReport.mutate({ type, format, ...range, groupBy })}
        >
          <Download className="h-4 w-4" aria-hidden />
          {EXPORT_FORMAT_LABELS[format]}
        </Button>
      ))}
    </div>
  );
}

// --- Tiles / layout ----------------------------------------------------------

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
          {label}
        </p>
        <p className="mt-1 text-xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

const CHART_HEIGHT = 'h-64 w-full';
const tooltipStyle = {
  background: 'var(--color-card)',
  border: '1px solid var(--color-border)',
  borderRadius: '0.5rem',
  fontSize: '0.8125rem',
} as const;

// --- Ingresos ----------------------------------------------------------------

function RevenueTab({ range }: { range: Range }) {
  const [groupBy, setGroupBy] = useState<ReportGroupBy>('DAY');
  const { data, isLoading } = trpc.reports.revenue.useQuery({ ...range, groupBy });
  type Row = RouterOutputs['reports']['revenue']['series'][number];
  const columns: ColumnDef<Row>[] = [
    { accessorKey: 'period', header: 'Período' },
    {
      accessorKey: 'total',
      header: 'Ingresos (S/)',
      cell: (c) => formatCurrency(c.row.original.total),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor="groupBy">Agrupar por</Label>
          <select
            id="groupBy"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as ReportGroupBy)}
            className="h-9 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 text-sm"
          >
            {REPORT_GROUP_BY.map((g) => (
              <option key={g} value={g}>
                {REPORT_GROUP_BY_LABELS[g]}
              </option>
            ))}
          </select>
        </div>
        <ExportButtons type="REVENUE" range={range} groupBy={groupBy} />
      </div>

      {isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <Tile label="Total" value={formatCurrency(data.total)} />
            <Tile label="Efectivo" value={formatCurrency(data.byMethod.CASH)} />
            <Tile label="Yape" value={formatCurrency(data.byMethod.YAPE)} />
            <Tile label="Plin" value={formatCurrency(data.byMethod.PLIN)} />
          </div>
          {data.series.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Ingresos por período</CardTitle>
              </CardHeader>
              <CardContent>
                <div className={CHART_HEIGHT}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.series} margin={{ top: 8, right: 8, bottom: 8, left: -8 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--color-border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="period"
                        tick={{ fontSize: 11 }}
                        stroke="var(--color-muted-foreground)"
                      />
                      <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                      <Tooltip
                        cursor={{ fill: 'var(--color-muted)' }}
                        contentStyle={tooltipStyle}
                        formatter={(value: number) => [formatCurrency(value), 'Ingresos']}
                      />
                      <Bar dataKey="total" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          )}
          <DataTable columns={columns} data={data.series} caption="Ingresos por período" />
        </>
      )}
    </div>
  );
}

// --- Clientes ----------------------------------------------------------------

function ClientsTab({ range }: { range: Range }) {
  const { data, isLoading } = trpc.reports.clients.useQuery(range);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="CLIENTS" range={range} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Tile label="Nuevos clientes" value={String(data.newClients)} />
          <Tile label="Nuevas membresías" value={String(data.newMemberships)} />
          <Tile label="Clientes activos" value={String(data.activeClients)} />
        </div>
      )}
    </div>
  );
}

// --- Morosidad ---------------------------------------------------------------

function DelinquencyTab() {
  const { data, isLoading } = trpc.reports.delinquency.useQuery();
  type Row = RouterOutputs['reports']['delinquency']['overdue'][number];
  const columns: ColumnDef<Row>[] = [
    { accessorKey: 'clientCode', header: 'Código' },
    { accessorKey: 'clientName', header: 'Cliente' },
    { accessorKey: 'planName', header: 'Plan' },
    {
      accessorKey: 'endDate',
      header: 'Vencimiento',
      cell: (c) => formatDate(c.row.original.endDate),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="DELINQUENCY" range={{}} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Tile label="Por vencer" value={String(data.upcomingCount)} />
            <Tile label="Morosos" value={String(data.overdueCount)} />
            <Tile label="En riesgo" value={String(data.atRiskCount)} />
          </div>
          <DataTable
            columns={columns}
            data={data.overdue}
            caption="Clientes morosos"
            emptyMessage="No hay clientes morosos."
          />
        </>
      )}
    </div>
  );
}

// --- Asistencia --------------------------------------------------------------

function AttendanceTab({ range }: { range: Range }) {
  const { data, isLoading } = trpc.reports.attendance.useQuery(range);
  const weekdayData = (data?.byWeekday ?? []).map((row) => ({
    label: WEEKDAY_LABELS[row.weekday],
    count: row.count,
  }));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="ATTENDANCE" range={range} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <Tile label="Total de asistencias" value={String(data.total)} />
          {data.total > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Asistencias por día de semana</CardTitle>
              </CardHeader>
              <CardContent>
                <div className={CHART_HEIGHT}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={weekdayData}
                      margin={{ top: 8, right: 8, bottom: 8, left: -16 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--color-border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11 }}
                        stroke="var(--color-muted-foreground)"
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11 }}
                        stroke="var(--color-muted-foreground)"
                      />
                      <Tooltip
                        cursor={{ fill: 'var(--color-muted)' }}
                        contentStyle={tooltipStyle}
                        formatter={(value: number) => [`${value}`, 'Asistencias']}
                      />
                      <Bar dataKey="count" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

// --- Retención ---------------------------------------------------------------

function RetentionTab({ range }: { range: Range }) {
  const { data, isLoading } = trpc.reports.retention.useQuery(range);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="RETENTION" range={range} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-4">
          <Tile label="Vigentes al inicio" value={String(data.startCount)} />
          <Tile label="Retenidos" value={String(data.retained)} />
          <Tile label="Abandonos" value={String(data.churned)} />
          <Tile label="Tasa de retención" value={`${Math.round(data.rate * 100)}%`} />
        </div>
      )}
    </div>
  );
}

// --- Caja --------------------------------------------------------------------

function CashTab({ range }: { range: Range }) {
  const { data, isLoading } = trpc.reports.cash.useQuery(range);
  type Row = RouterOutputs['reports']['cash']['sessions'][number];
  const columns: ColumnDef<Row>[] = [
    {
      accessorKey: 'openedAt',
      header: 'Apertura',
      cell: (c) => formatDate(c.row.original.openedAt),
    },
    {
      accessorKey: 'openingAmount',
      header: 'Inicial',
      cell: (c) => formatCurrency(c.row.original.openingAmount),
    },
    {
      accessorKey: 'income',
      header: 'Ingresos',
      cell: (c) => formatCurrency(c.row.original.income),
    },
    {
      accessorKey: 'expenses',
      header: 'Egresos',
      cell: (c) => formatCurrency(c.row.original.expenses),
    },
    {
      accessorKey: 'difference',
      header: 'Diferencia',
      cell: (c) =>
        c.row.original.difference == null ? '—' : formatCurrency(c.row.original.difference),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="CASH" range={range} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Tile label="Total ingresos" value={formatCurrency(data.totalIncome)} />
            <Tile label="Total egresos" value={formatCurrency(data.totalExpenses)} />
          </div>
          <DataTable
            columns={columns}
            data={data.sessions}
            caption="Turnos de caja cerrados"
            emptyMessage="No hay turnos cerrados en el rango."
          />
        </>
      )}
    </div>
  );
}
