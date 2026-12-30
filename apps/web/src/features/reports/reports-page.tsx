import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDown, ArrowUp, Download, Minus } from 'lucide-react';
import {
  EXPORT_FORMATS,
  EXPORT_FORMAT_LABELS,
  REPORT_GROUP_BY,
  REPORT_GROUP_BY_LABELS,
  type ExportFormat,
  type ReportGroupBy,
  type ReportType,
} from '@crm-gym/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toaster';
import { formatCurrency, formatDate, formatDateTime, WEEKDAY_LABELS } from '@/lib/format';
import { trpc } from '@/lib/trpc';
import { useCan } from '@/features/auth/use-can';
import { useActiveModules } from '@/features/platform/use-active-modules';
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
  const { modules } = useActiveModules();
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
          {financial && <TabsTrigger value="comparative">Comparativo</TabsTrigger>}
          {modules.inventory && <TabsTrigger value="inventory">Inventario</TabsTrigger>}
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
        {financial && (
          <TabsContent value="comparative">
            <ComparativeTab range={range} />
          </TabsContent>
        )}
        {modules.inventory && (
          <TabsContent value="inventory">
            <InventoryTab range={range} />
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
          <div className="grid gap-4 sm:grid-cols-2">
            <Tile label="Membresías" value={formatCurrency(data.byKind.membership)} />
            <Tile label="Productos" value={formatCurrency(data.byKind.product)} />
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
      cell: (c) => formatDateTime(c.row.original.openedAt),
    },
    {
      accessorKey: 'closedAt',
      header: 'Cierre',
      cell: (c) =>
        c.row.original.closedAt == null ? '—' : formatDateTime(c.row.original.closedAt),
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

// --- Comparativo por período -------------------------------------------------

type ComparativeMetric = RouterOutputs['reports']['comparative']['metrics'][number];

/** Formatea el valor de una métrica: soles para ingresos, entero para conteos. */
function formatMetricValue(metric: ComparativeMetric): string {
  return metric.key === 'revenue' ? formatCurrency(metric.current) : String(metric.current);
}

function formatMetricPrevious(metric: ComparativeMetric): string {
  return metric.key === 'revenue' ? formatCurrency(metric.previous) : String(metric.previous);
}

/** Badge de variación: verde si sube, rojo si baja, neutro si igual o indefinido. */
function VariationBadge({ pct }: { pct: number | null }) {
  if (pct === null) {
    return (
      <Badge variant="muted">
        <Minus className="h-3 w-3" aria-hidden />
        n/d
      </Badge>
    );
  }
  const percent = `${pct > 0 ? '+' : ''}${(pct * 100).toFixed(1)}%`;
  if (pct === 0) {
    return (
      <Badge variant="muted">
        <Minus className="h-3 w-3" aria-hidden />
        {percent}
      </Badge>
    );
  }
  const up = pct > 0;
  return (
    <Badge variant={up ? 'success' : 'danger'}>
      {up ? (
        <ArrowUp className="h-3 w-3" aria-hidden />
      ) : (
        <ArrowDown className="h-3 w-3" aria-hidden />
      )}
      {percent}
    </Badge>
  );
}

// --- Inventario (Fase 4) -----------------------------------------------------

function InventoryTab({ range }: { range: Range }) {
  const can = useCan();
  const financial = can('report:financial');
  const { data, isLoading } = trpc.reports.inventory.useQuery(range);

  type StockRow = RouterOutputs['reports']['inventory']['stock'][number];
  type TopRow = RouterOutputs['reports']['inventory']['topProducts'][number];

  const stockColumns: ColumnDef<StockRow>[] = [
    { accessorKey: 'name', header: 'Producto' },
    { accessorKey: 'stock', header: 'Stock' },
    { accessorKey: 'lowStockThreshold', header: 'Umbral' },
    {
      accessorKey: 'lowStock',
      header: 'Estado',
      cell: (c) =>
        c.row.original.lowStock ? (
          <Badge variant="warning">Stock bajo</Badge>
        ) : (
          <Badge variant="success">OK</Badge>
        ),
    },
  ];

  const topColumns: ColumnDef<TopRow>[] = [
    { accessorKey: 'name', header: 'Producto' },
    { accessorKey: 'quantitySold', header: 'Vendidos' },
    ...(financial
      ? [
          {
            accessorKey: 'revenue',
            header: 'Ingresos (S/)',
            cell: (c: { row: { original: TopRow } }) =>
              c.row.original.revenue == null ? '—' : formatCurrency(c.row.original.revenue),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="INVENTORY" range={range} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Tile label="Productos activos" value={String(data.totalProducts)} />
            <Tile label="Con stock bajo" value={String(data.lowStockCount)} />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Niveles de stock</h3>
            <DataTable
              columns={stockColumns}
              data={data.stock}
              caption="Niveles de stock"
              emptyMessage="No hay productos activos."
            />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Más vendidos (en el rango)</h3>
            <DataTable
              columns={topColumns}
              data={data.topProducts}
              caption="Productos más vendidos"
              emptyMessage="No hay ventas en el rango."
            />
          </div>
        </>
      )}
    </div>
  );
}

function ComparativeTab({ range }: { range: Range }) {
  const { data, isLoading } = trpc.reports.comparative.useQuery(range);
  const chartData = (data?.metrics ?? []).map((m) => ({
    label: m.label,
    variation: m.pct === null ? 0 : Math.round(m.pct * 1000) / 10,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ExportButtons type="COMPARATIVE" range={range} />
      </div>
      {isLoading || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <p className="text-xs text-[var(--color-muted-foreground)]">
            Comparado con el período anterior equivalente ({formatDate(data.previousFrom)} a{' '}
            {formatDate(data.previousTo)}).
          </p>
          <Card>
            <CardContent className="overflow-x-auto py-4">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Comparativo por período</caption>
                <thead className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Métrica
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Actual
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Anterior
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Variación
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.metrics.map((m) => (
                    <tr key={m.key} className="border-t border-[var(--color-border)]">
                      <td className="px-3 py-2 font-medium">{m.label}</td>
                      <td className="px-3 py-2 text-right">{formatMetricValue(m)}</td>
                      <td className="px-3 py-2 text-right text-[var(--color-muted-foreground)]">
                        {formatMetricPrevious(m)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end">
                          <VariationBadge pct={m.pct} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Variación por métrica (%)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={CHART_HEIGHT}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 8, left: -8 }}>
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
                      tick={{ fontSize: 11 }}
                      stroke="var(--color-muted-foreground)"
                      unit="%"
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--color-muted)' }}
                      contentStyle={tooltipStyle}
                      formatter={(value: number) => [`${value}%`, 'Variación']}
                    />
                    <Bar dataKey="variation" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
