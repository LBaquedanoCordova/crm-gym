import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { OPTIONAL_MODULE_LABELS, updateBillingConfigSchema } from '@crm-gym/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { trpc } from '@/lib/trpc';
import { toast } from '@/components/ui/toaster';

/**
 * Configuración del negocio (owner): activación de módulos opcionales y datos de
 * facturación electrónica. Un módulo desactivado desaparece de la navegación.
 */
export function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Configuración"
        description="Activa módulos opcionales y configura la facturación electrónica."
      />
      <ModulesCard />
      <BillingConfigCard />
    </div>
  );
}

function ModulesCard() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.platform.modules.active.useQuery();
  const { data: billingConfig } = trpc.billing.config.get.useQuery();
  // La facturación no se puede activar sin un RUC configurado (regla del servidor).
  const billingReady = Boolean(billingConfig?.ruc);

  const update = trpc.platform.modules.update.useMutation({
    onSuccess: async () => {
      // El estado de facturación (billingEnabled) también vive en la config: invalídala
      // para que la tarjeta de abajo refleje el cambio de inmediato (fuente única).
      await Promise.all([
        utils.platform.modules.active.invalidate(),
        utils.billing.config.get.invalidate(),
      ]);
      toast.success('Módulos actualizados.');
    },
    onError: (error) => toast.error(error.message),
  });

  const toggle = (module: 'inventory' | 'billing', value: boolean) => {
    if (!data) return;
    update.mutate({
      inventoryEnabled: module === 'inventory' ? value : data.inventory,
      billingEnabled: module === 'billing' ? value : data.billing,
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Módulos opcionales</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {isLoading || !data ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          (['inventory', 'billing'] as const).map((module) => {
            // Solo bloquea ACTIVAR facturación sin RUC; apagarla siempre se permite.
            const blocked = module === 'billing' && !data.billing && !billingReady;
            return (
              <label
                key={module}
                className={`flex items-center justify-between gap-4 rounded-md border border-[var(--color-border)] p-3 text-sm ${
                  blocked ? 'opacity-70' : ''
                }`}
              >
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{OPTIONAL_MODULE_LABELS[module]}</span>
                  {blocked && (
                    <span className="text-xs text-[var(--color-muted-foreground)]">
                      Configura el RUC del emisor abajo para poder activarla.
                    </span>
                  )}
                </span>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-[var(--color-input)]"
                  checked={data[module]}
                  disabled={update.isPending || blocked}
                  onChange={(e) => toggle(module, e.target.checked)}
                />
              </label>
            );
          })
        )}
        <p className="text-xs text-[var(--color-muted-foreground)]">
          Para emitir boletas, además de activar Facturación configura el RUC del emisor abajo.
        </p>
      </CardContent>
    </Card>
  );
}

function BillingConfigCard() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.billing.config.get.useQuery();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(updateBillingConfigSchema),
    defaultValues: {
      billingEnabled: false,
      ruc: '',
      legalName: '',
      series: 'B001',
      oseBaseUrl: '',
      oseToken: '',
    },
  });

  useEffect(() => {
    if (data) {
      reset({
        billingEnabled: data.billingEnabled,
        ruc: data.ruc ?? '',
        legalName: data.legalName ?? '',
        series: data.series,
        oseBaseUrl: data.oseBaseUrl ?? '',
        oseToken: '',
      });
    }
  }, [data, reset]);

  const update = trpc.billing.config.update.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.billing.config.get.invalidate(),
        utils.platform.modules.active.invalidate(),
      ]);
      toast.success('Facturación actualizada.');
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = handleSubmit((values) => update.mutate(values));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Facturación electrónica (SUNAT / OSE)</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading || !data ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            {/*
              La activación de la facturación se controla desde "Módulos opcionales"
              (arriba) — fuente única de verdad. Aquí solo se configuran los datos del
              emisor; `billingEnabled` viaja en el formulario con su valor guardado sin
              exponer un segundo control que pueda contradecir al toggle.
            */}
            <p
              className="rounded-md border border-[var(--color-border)] bg-[var(--color-muted)] p-3 text-xs text-[var(--color-muted-foreground)]"
              role="status"
            >
              {data.billingEnabled
                ? 'La facturación electrónica está activa. Puedes desactivarla en "Módulos opcionales".'
                : 'La facturación está inactiva. Configura el RUC aquí y actívala en "Módulos opcionales".'}
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="RUC del emisor" htmlFor="ruc" error={errors.ruc?.message}>
                <Input id="ruc" inputMode="numeric" {...register('ruc')} />
              </Field>
              <Field label="Serie" htmlFor="series" error={errors.series?.message}>
                <Input id="series" {...register('series')} />
              </Field>
            </div>

            <Field label="Razón social" htmlFor="legalName" error={errors.legalName?.message}>
              <Input id="legalName" {...register('legalName')} />
            </Field>

            <Field
              label="URL base del OSE"
              htmlFor="oseBaseUrl"
              error={errors.oseBaseUrl?.message}
              hint="En Fase 4 la emisión corre en modo local; el alta real del OSE es Fase 5."
            >
              <Input id="oseBaseUrl" {...register('oseBaseUrl')} />
            </Field>

            <Field
              label="Token del OSE"
              htmlFor="oseToken"
              error={errors.oseToken?.message}
              hint={
                data.oseConfigured
                  ? 'Hay un token guardado. Déjalo vacío para conservarlo.'
                  : 'Se guarda cifrado; nunca se muestra.'
              }
            >
              <Input
                id="oseToken"
                type="password"
                placeholder="••••••••"
                {...register('oseToken')}
              />
            </Field>

            <div className="flex justify-end">
              <Button type="submit" disabled={update.isPending}>
                {update.isPending ? 'Guardando…' : 'Guardar facturación'}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
