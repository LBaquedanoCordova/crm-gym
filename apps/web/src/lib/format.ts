const currencyFormatter = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
});

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});

/** Etiquetas de los días de la semana (0=domingo), para estadísticas. */
export const WEEKDAY_LABELS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

/** Formatea un monto en soles (S/). */
export function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

/** Formatea una fecha en formato es-PE (dd/mm/aaaa). */
export function formatDate(value: string | Date): string {
  return dateFormatter.format(new Date(value));
}

/** Formatea una hora (HH:mm) en zona de Lima. */
export function formatTime(value: string | Date): string {
  return timeFormatter.format(new Date(value));
}

/** Formatea fecha y hora (dd/mm/aaaa HH:mm) en zona de Lima. */
export function formatDateTime(value: string | Date): string {
  return dateTimeFormatter.format(new Date(value));
}
