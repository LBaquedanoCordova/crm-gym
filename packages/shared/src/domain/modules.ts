/**
 * Módulos opcionales activables por negocio (Fase 4, definición de producto §3, §9).
 * El núcleo está siempre presente; estos se activan/desactivan por tenant y, si un
 * módulo está desactivado, no aparece en la UI del gym. El frontend consume estas
 * constantes para el gating de navegación/rutas y la pantalla de configuración.
 */

export const OPTIONAL_MODULES = ['inventory', 'billing'] as const;
export type OptionalModule = (typeof OPTIONAL_MODULES)[number];

export const OPTIONAL_MODULE_LABELS: Record<OptionalModule, string> = {
  inventory: 'Inventario y ventas',
  billing: 'Facturación electrónica',
};

/** Estado de activación de los módulos opcionales de un negocio. */
export type ActiveModules = Record<OptionalModule, boolean>;
