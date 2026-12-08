import { parseDurationToMs } from './duration.js';

describe('parseDurationToMs', () => {
  it('convierte unidades a milisegundos', () => {
    expect(parseDurationToMs('500ms')).toBe(500);
    expect(parseDurationToMs('30s')).toBe(30_000);
    expect(parseDurationToMs('15m')).toBe(900_000);
    expect(parseDurationToMs('1h')).toBe(3_600_000);
    expect(parseDurationToMs('7d')).toBe(604_800_000);
  });

  it('rechaza formatos inválidos', () => {
    expect(() => parseDurationToMs('abc')).toThrow();
    expect(() => parseDurationToMs('10')).toThrow();
  });
});
