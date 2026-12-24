import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { WEEKDAY_LABELS, formatDate } from '@/lib/format';
import { trpc } from '@/lib/trpc';

export function AttendanceStatsPage() {
  const { data, isLoading } = trpc.access.stats.useQuery({});

  const hourData = useMemo(
    () =>
      (data?.byHour ?? []).map((row) => ({
        label: `${String(row.hour).padStart(2, '0')}h`,
        count: row.count,
      })),
    [data],
  );
  const weekdayData = useMemo(
    () =>
      (data?.byWeekday ?? []).map((row) => ({
        label: WEEKDAY_LABELS[row.weekday],
        count: row.count,
      })),
    [data],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Estadísticas de asistencia"
        description="Horas pico y frecuencia de ingreso."
      />

      {isLoading || !data ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Tile label="Asistencias" value={data.total.toString()} />
            <Tile label="Desde" value={formatDate(data.from)} />
            <Tile label="Hasta" value={formatDate(data.to)} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Horas pico</CardTitle>
            </CardHeader>
            <CardContent>
              {data.total === 0 ? (
                <EmptyChart />
              ) : (
                <ChartFrame>
                  <BarChart data={hourData} margin={{ top: 8, right: 8, bottom: 8, left: -16 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11 }}
                      interval={1}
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
                      formatter={(value: number) => [`${value}`, 'Ingresos']}
                    />
                    <Bar dataKey="count" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartFrame>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Frecuencia por día</CardTitle>
            </CardHeader>
            <CardContent>
              {data.total === 0 ? (
                <EmptyChart />
              ) : (
                <ChartFrame>
                  <BarChart data={weekdayData} margin={{ top: 8, right: 8, bottom: 8, left: -16 }}>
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
                      formatter={(value: number) => [`${value}`, 'Ingresos']}
                    />
                    <Bar dataKey="count" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartFrame>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

const tooltipStyle = {
  background: 'var(--color-card)',
  border: '1px solid var(--color-border)',
  borderRadius: '0.5rem',
  fontSize: '0.8125rem',
} as const;

function ChartFrame({ children }: { children: React.ReactElement }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function EmptyChart() {
  return (
    <p className="py-16 text-center text-sm text-[var(--color-muted-foreground)]">
      Aún no hay asistencias registradas en este período.
    </p>
  );
}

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
