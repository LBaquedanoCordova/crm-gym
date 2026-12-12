import { describe, expect, it } from 'vitest';
import { formatCurrency, formatDate } from './format';

describe('format', () => {
  it('formatea montos en soles', () => {
    const result = formatCurrency(100);
    expect(result).toContain('100');
    expect(result).toMatch(/S\/|PEN/);
  });

  it('formatea fechas en formato es-PE (dd/mm/aaaa)', () => {
    // Fecha local a mediodía para evitar corrimientos por zona horaria.
    expect(formatDate(new Date(2026, 0, 15, 12))).toBe('15/01/2026');
  });
});
