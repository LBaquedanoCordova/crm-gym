/**
 * Constantes y etiquetas del dominio de acceso y asistencia (definición de
 * producto §5, §8). Enums en sincronía con Prisma (`AttendanceMethod`,
 * `AccessResult`). La validación de vigencia al ingresar reutiliza el estado
 * derivado de la membresía (ver membership-rules en el backend).
 */

// --- Método de registro de ingreso ---------------------------------------
export const ATTENDANCE_METHODS = ['MANUAL', 'QR'] as const;
export type AttendanceMethod = (typeof ATTENDANCE_METHODS)[number];

export const ATTENDANCE_METHOD_LABELS: Record<AttendanceMethod, string> = {
  MANUAL: 'Manual',
  QR: 'Código QR',
};

// --- Resultado de la validación de acceso ---------------------------------
/**
 * ALLOWED: membresía vigente, ingreso permitido. GRACE: vencida dentro del
 * período de gracia (1 día) — se permite con alerta y recepción decide. DENIED:
 * vencida pasada la gracia, anulada o sin membresía — se alerta/bloquea.
 */
export const ACCESS_RESULTS = ['ALLOWED', 'GRACE', 'DENIED'] as const;
export type AccessResult = (typeof ACCESS_RESULTS)[number];

export const ACCESS_RESULT_LABELS: Record<AccessResult, string> = {
  ALLOWED: 'Permitido',
  GRACE: 'En gracia',
  DENIED: 'Denegado',
};

// --- Reglas de negocio (parámetros) ---------------------------------------
/**
 * Días sin asistir para considerar a un cliente en riesgo de abandono
 * (definición de producto §8). Valor operativo; configurable por negocio en
 * fase futura.
 */
export const ABANDONMENT_RISK_DAYS = 7;
