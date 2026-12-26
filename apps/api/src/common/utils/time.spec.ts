import { describe, expect, it } from 'vitest';
import { limaDayEndUtc, limaDayStartUtc, limaToday, toLimaMinute, toYmd } from './time.js';

/**
 * Utilidades de fecha en zona de Lima (UTC-5 fijo). Se testean los límites de día
 * usados por los filtros de rango de reportes, que deben ser coherentes entre sí y
 * con el resto del sistema (evita el desfase al interpretar fechas en UTC/local).
 */
describe('time (Lima helpers)', () => {
  it('limaDayStartUtc: instante UTC de las 00:00 Lima del día de "now"', () => {
    // 2026-12-01T10:00:00Z = 05:00 Lima del 1/12 → inicio de día Lima = 05:00 UTC.
    expect(limaDayStartUtc(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe(
      '2026-12-01T05:00:00.000Z',
    );
  });

  it('limaDayEndUtc: último milisegundo del día Lima de "now"', () => {
    expect(limaDayEndUtc(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe(
      '2026-12-02T04:59:59.999Z',
    );
  });

  it('limaDayEndUtc: respeta el día Lima cerca de la medianoche local', () => {
    // 2026-12-01T04:30:00Z = 23:30 Lima del 30/11 → fin de día Lima = 1/12 04:59:59.999Z.
    expect(limaDayEndUtc(new Date('2026-12-01T04:30:00Z')).toISOString()).toBe(
      '2026-12-01T04:59:59.999Z',
    );
  });

  it('limaDayEndUtc − limaDayStartUtc es exactamente un día menos 1 ms', () => {
    const now = new Date('2026-07-15T18:45:00Z');
    expect(limaDayEndUtc(now).getTime() - limaDayStartUtc(now).getTime()).toBe(86_400_000 - 1);
  });

  it('toYmd y limaToday coinciden en el día calendario de Lima', () => {
    // 2026-01-01T02:00:00Z = 31/12/2025 21:00 Lima.
    expect(toYmd(limaToday(new Date('2026-01-01T02:00:00Z')))).toBe('2025-12-31');
  });

  it('toLimaMinute: formatea un timestamp en hora de Lima (no UTC)', () => {
    // 2026-12-02T01:30:00Z = 20:30 Lima del 1/12.
    expect(toLimaMinute(new Date('2026-12-02T01:30:00Z'))).toBe('2026-12-01 20:30');
  });
});
