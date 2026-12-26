import type { ActiveModules, OptionalModule } from '@crm-gym/shared';
import { trpc } from '@/lib/trpc';

const DEFAULT_MODULES: ActiveModules = { inventory: false, billing: false };

/**
 * Módulos opcionales activos del negocio (Fase 4). Lo consume el nav y las pantallas
 * para el gating: un módulo desactivado no aparece en la UI (el servidor además lo
 * refuerza con PRECONDITION_FAILED). Mientras carga, asume todo desactivado para no
 * mostrar algo que luego desaparezca.
 */
export function useActiveModules(): { modules: ActiveModules; isLoading: boolean } {
  const { data, isLoading } = trpc.platform.modules.active.useQuery(undefined, {
    staleTime: 60_000,
  });
  return { modules: data ?? DEFAULT_MODULES, isLoading };
}

/** Predicado puntual para un módulo concreto. */
export function useModuleEnabled(module: OptionalModule): boolean {
  return useActiveModules().modules[module];
}
