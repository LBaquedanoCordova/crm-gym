import { describe, expect, it } from 'vitest';
import {
  bucketRevenue,
  computeComparison,
  computeRetention,
  limaBucketKey,
} from './report-calcs.js';

// Instante UTC cuyo día de Lima (UTC-5) es conocido.
const at = (iso: string): Date => new Date(iso);

describe('limaBucketKey', () => {
  it('agrupa por día en hora de Lima (no UTC)', () => {
    // 2026-12-25 02:00 UTC = 2026-12-24 21:00 Lima → día 2026-12-24.
    expect(limaBucketKey(at('2026-12-25T02:00:00Z'), 'DAY')).toBe('2026-12-24');
  });

  it('agrupa por mes', () => {
    expect(limaBucketKey(at('2026-12-15T12:00:00Z'), 'MONTH')).toBe('2026-12');
  });

  it('agrupa por semana al lunes ISO', () => {
    // 2026-12-25 (Lima) es viernes → el lunes de esa semana es 2026-12-21.
    expect(limaBucketKey(at('2026-12-25T15:00:00Z'), 'WEEK')).toBe('2026-12-21');
  });
});

describe('bucketRevenue', () => {
  it('suma por período y ordena cronológicamente', () => {
    const rows = [
      { createdAt: at('2026-12-24T15:00:00Z'), amount: 100 },
      { createdAt: at('2026-12-24T18:00:00Z'), amount: 50 },
      { createdAt: at('2026-12-23T15:00:00Z'), amount: 30 },
    ];
    expect(bucketRevenue(rows, 'DAY')).toEqual([
      { period: '2026-12-23', total: 30 },
      { period: '2026-12-24', total: 150 },
    ]);
  });

  it('redondea a 2 decimales', () => {
    const rows = [
      { createdAt: at('2026-12-24T15:00:00Z'), amount: 10.1 },
      { createdAt: at('2026-12-24T16:00:00Z'), amount: 0.2 },
    ];
    expect(bucketRevenue(rows, 'DAY')[0].total).toBe(10.3);
  });

  it('devuelve lista vacía sin datos', () => {
    expect(bucketRevenue([], 'MONTH')).toEqual([]);
  });
});

describe('computeRetention', () => {
  it('cuenta retenidos y abandonos', () => {
    const result = computeRetention(['a', 'b', 'c', 'd'], ['a', 'c', 'x']);
    expect(result.startCount).toBe(4);
    expect(result.retained).toBe(2); // a, c
    expect(result.churned).toBe(2); // b, d
    expect(result.rate).toBe(0.5);
  });

  it('tasa 0 sin clientes al inicio', () => {
    expect(computeRetention([], ['a'])).toEqual({
      startCount: 0,
      retained: 0,
      churned: 0,
      rate: 0,
    });
  });

  it('retención total cuando todos siguen vigentes', () => {
    const result = computeRetention(['a', 'b'], ['a', 'b', 'c']);
    expect(result.rate).toBe(1);
    expect(result.churned).toBe(0);
  });
});

describe('computeComparison', () => {
  it('crecimiento: delta positivo y variación como fracción', () => {
    expect(computeComparison(150, 100)).toEqual({ delta: 50, pct: 0.5 });
  });

  it('caída: delta negativo y variación negativa', () => {
    expect(computeComparison(80, 100)).toEqual({ delta: -20, pct: -0.2 });
  });

  it('período anterior en cero: variación indefinida (null), no divide por cero', () => {
    expect(computeComparison(100, 0)).toEqual({ delta: 100, pct: null });
  });

  it('sin cambios: delta y variación en cero', () => {
    expect(computeComparison(100, 100)).toEqual({ delta: 0, pct: 0 });
  });

  it('ambos en cero: delta y variación en cero', () => {
    expect(computeComparison(0, 0)).toEqual({ delta: 0, pct: 0 });
  });

  it('redondea delta a 2 decimales y variación a 4', () => {
    expect(computeComparison(10, 3)).toEqual({ delta: 7, pct: 2.3333 });
  });
});
