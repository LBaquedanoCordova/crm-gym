import {
  GRACE_PERIOD_DAYS,
  MAX_FREEZE_DAYS_PER_PERIOD,
  UPCOMING_EXPIRATION_DAYS,
} from '@crm-gym/shared';
import {
  applyDiscount,
  applyFreeze,
  computeEndDate,
  computeRenewal,
  deriveMembershipState,
} from './membership-rules.js';

// Fechas en UTC a granularidad de día (las membresías usan @db.Date).
const utc = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m - 1, d));

describe('computeEndDate', () => {
  it('un plan de 30 días desde el 1-ene vence (último día válido) el 30-ene', () => {
    expect(computeEndDate(utc(2026, 1, 1), 30)).toEqual(utc(2026, 1, 30));
  });

  it('un pase diario (1 día) vence el mismo día de inicio', () => {
    expect(computeEndDate(utc(2026, 1, 1), 1)).toEqual(utc(2026, 1, 1));
  });
});

describe('deriveMembershipState (vencimiento, por vencer, gracia)', () => {
  const opts = { graceDays: GRACE_PERIOD_DAYS, upcomingDays: UPCOMING_EXPIRATION_DAYS };
  const endDate = utc(2026, 1, 30);

  it('vigente lejos del vencimiento → ACTIVE', () => {
    expect(deriveMembershipState(utc(2026, 1, 10), endDate, 'ACTIVE', opts)).toBe('ACTIVE');
  });

  it('dentro del umbral de "por vencer" → UPCOMING', () => {
    expect(deriveMembershipState(utc(2026, 1, 25), endDate, 'ACTIVE', opts)).toBe('UPCOMING');
  });

  it('el último día válido (fecha de vencimiento) → UPCOMING', () => {
    expect(deriveMembershipState(utc(2026, 1, 30), endDate, 'ACTIVE', opts)).toBe('UPCOMING');
  });

  it('el día siguiente al vencimiento → GRACE (período de gracia de 1 día)', () => {
    expect(deriveMembershipState(utc(2026, 1, 31), endDate, 'ACTIVE', opts)).toBe('GRACE');
  });

  it('pasado el período de gracia → EXPIRED (moroso)', () => {
    expect(deriveMembershipState(utc(2026, 2, 1), endDate, 'ACTIVE', opts)).toBe('EXPIRED');
  });

  it('congelada sin ventana de pausa (frozenUntil nulo) → FROZEN', () => {
    expect(deriveMembershipState(utc(2026, 2, 1), endDate, 'FROZEN', opts)).toBe('FROZEN');
  });

  it('congelada dentro de la ventana de pausa (now < frozenUntil) → FROZEN', () => {
    const frozenUntil = utc(2026, 1, 25);
    expect(deriveMembershipState(utc(2026, 1, 20), endDate, 'FROZEN', opts, frozenUntil)).toBe(
      'FROZEN',
    );
  });

  it('congelada cuya pausa ya terminó (now >= frozenUntil) → se reanuda y deriva de la fecha', () => {
    const frozenUntil = utc(2026, 1, 20);
    // now=25-ene, vence 30-ene (umbral por vencer) → UPCOMING (auto-reanudación lógica).
    expect(deriveMembershipState(utc(2026, 1, 25), endDate, 'FROZEN', opts, frozenUntil)).toBe(
      'UPCOMING',
    );
  });

  it('el día exacto de fin de pausa (now === frozenUntil) ya está reanudada', () => {
    const frozenUntil = utc(2026, 1, 20);
    expect(deriveMembershipState(utc(2026, 1, 20), endDate, 'FROZEN', opts, frozenUntil)).toBe(
      'ACTIVE',
    );
  });

  it('una membresía anulada siempre deriva a CANCELLED', () => {
    expect(deriveMembershipState(utc(2026, 1, 10), endDate, 'CANCELLED', opts)).toBe('CANCELLED');
  });
});

describe('applyFreeze (pausa real: extiende el vencimiento y define la ventana)', () => {
  const now = utc(2026, 1, 20);

  it('extiende el vencimiento y fija frozenUntil = hoy + días de pausa', () => {
    const result = applyFreeze(utc(2026, 1, 30), 5, 0, MAX_FREEZE_DAYS_PER_PERIOD, now);
    expect(result.newEndDate).toEqual(utc(2026, 2, 4));
    expect(result.frozenDaysUsed).toBe(5);
    expect(result.frozenUntil).toEqual(utc(2026, 1, 25));
  });

  it('acumula los días usados en el período', () => {
    const result = applyFreeze(utc(2026, 1, 30), 3, 2, MAX_FREEZE_DAYS_PER_PERIOD, now);
    expect(result.frozenDaysUsed).toBe(5);
  });

  it('rechaza si supera el máximo de días por período', () => {
    expect(() => applyFreeze(utc(2026, 1, 30), 6, 2, MAX_FREEZE_DAYS_PER_PERIOD, now)).toThrow();
  });

  it('rechaza días no positivos', () => {
    expect(() => applyFreeze(utc(2026, 1, 30), 0, 0, MAX_FREEZE_DAYS_PER_PERIOD, now)).toThrow();
  });
});

describe('computeRenewal (renovación)', () => {
  it('si sigue vigente, encadena el nuevo período tras el vencimiento actual', () => {
    const result = computeRenewal(utc(2026, 1, 30), utc(2026, 1, 20), 30);
    expect(result.startDate).toEqual(utc(2026, 1, 31));
    expect(result.endDate).toEqual(utc(2026, 3, 1));
  });

  it('si ya venció, el nuevo período arranca hoy', () => {
    const result = computeRenewal(utc(2026, 1, 30), utc(2026, 2, 15), 30);
    expect(result.startDate).toEqual(utc(2026, 2, 15));
    expect(result.endDate).toEqual(utc(2026, 3, 16));
  });
});

describe('applyDiscount', () => {
  it('aplica el porcentaje y redondea a 2 decimales', () => {
    expect(applyDiscount(100, 10)).toBe(90);
    expect(applyDiscount(99.9, 15)).toBe(84.92);
  });

  it('sin descuento devuelve el precio base', () => {
    expect(applyDiscount(120, undefined)).toBe(120);
    expect(applyDiscount(120, 0)).toBe(120);
  });

  it('rechaza porcentajes fuera de rango', () => {
    expect(() => applyDiscount(100, -5)).toThrow();
    expect(() => applyDiscount(100, 150)).toThrow();
  });
});
