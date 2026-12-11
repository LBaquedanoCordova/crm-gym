const currencyFormatter = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
});

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Formatea un monto en soles (S/). */
export function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

/** Formatea una fecha en formato es-PE (dd/mm/aaaa). */
export function formatDate(value: string | Date): string {
  return dateFormatter.format(new Date(value));
}
