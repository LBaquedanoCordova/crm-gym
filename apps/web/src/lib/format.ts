const currencyFormatter = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
});

// Día calendario en zona de Lima (para timestamps: creado, pagos, asistencias).
const limaDayFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Lima',
});

// Columnas de solo-fecha (@db.Date) que el backend expone como 'YYYY-MM-DD'.
const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Día de hoy en zona de Lima como 'YYYY-MM-DD' (en-CA ya emite ese formato).
const limaYmdFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' });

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

/** Día de hoy en zona de Lima como 'YYYY-MM-DD' (p. ej. para acotar inputs de fecha). */
export function limaTodayYmd(): string {
  return limaYmdFormatter.format(new Date());
}

/**
 * Formatea una fecha en formato es-PE (dd/mm/aaaa). Si recibe una fecha-calendario
 * 'YYYY-MM-DD' (columna `@db.Date`), la formatea TAL CUAL, sin conversión de zona
 * (evita el desfase de 1 día). Si recibe un timestamp (Date/ISO), muestra el día
 * calendario en zona de Lima.
 */
export function formatDate(value: string | Date): string {
  if (typeof value === 'string' && YMD_PATTERN.test(value)) {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }
  return limaDayFormatter.format(new Date(value));
}

/** Formatea una hora (HH:mm) en zona de Lima. */
export function formatTime(value: string | Date): string {
  return timeFormatter.format(new Date(value));
}

/** Formatea fecha y hora (dd/mm/aaaa HH:mm) en zona de Lima. */
export function formatDateTime(value: string | Date): string {
  return dateTimeFormatter.format(new Date(value));
}
