import {
  GRACE_PERIOD_DAYS,
  MAX_FREEZE_DAYS_PER_PERIOD,
  UPCOMING_EXPIRATION_DAYS,
} from '@crm-gym/shared';
import {
  applyDiscount,
  applyFreeze,
  addMonths,
  canFreeze,
  computeEndDate,
  computeRenewal,
  deriveMembershipState,
  reconcileResume,
} from './membership-rules.js';

// Fechas en UTC a granularidad de día (las membresías usan @db.Date).
const utc = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m - 1, d));

describe('addMonths (meses calendario con clamping de fin de mes)', () => {
  it('suma meses conservando el día', () => {
    expect(addMonths(utc(2026, 1, 15), 1)).toEqual(utc(2026, 2, 15));
    expect(addMonths(utc(2026, 1, 1), 3)).toEqual(utc(2026, 4, 1));
  });

  it('ajusta al último día si el mes destino es más corto', () => {
    expect(addMonths(utc(2027, 1, 31), 1)).toEqual(utc(2027, 2, 28)); // feb no bisiesto
    expect(addMonths(utc(2028, 1, 31), 1)).toEqual(utc(2028, 2, 29)); // feb bisiesto
  });
});

describe('computeEndDate (vigencia mensual inclusiva / por días)', () => {
  it('MONTH/1 desde el 1-dic vence (último día válido) el 31-dic', () => {
    expect(computeEndDate(utc(2026, 12, 1), 'MONTH', 1)).toEqual(utc(2026, 12, 31));
  });

  it('MONTH/1 desde el 1-feb vence el 28-feb (el mes manda)', () => {
    expect(computeEndDate(utc(2027, 2, 1), 'MONTH', 1)).toEqual(utc(2027, 2, 28));
  });

  it('MONTH/1 desde el 1-jun vence el 30-jun', () => {
    expect(computeEndDate(utc(2027, 6, 1), 'MONTH', 1)).toEqual(utc(2027, 6, 30));
  });

  it('MONTH a mitad de mes vence el día anterior al mismo día del mes siguiente', () => {
    expect(computeEndDate(utc(2027, 1, 15), 'MONTH', 1)).toEqual(utc(2027, 2, 14));
  });

  it('MONTH/3 (trimestral) desde el 1-ene vence el 31-mar', () => {
    expect(computeEndDate(utc(2027, 1, 1), 'MONTH', 3)).toEqual(utc(2027, 3, 31));
  });

  it('DAY/1 (pase diario) vence el mismo día de inicio', () => {
    expect(computeEndDate(utc(2026, 1, 1), 'DAY', 1)).toEqual(utc(2026, 1, 1));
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

describe('canFreeze (umbral de 7 días de vigencia restante)', () => {
  const now = utc(2026, 2, 5);

  it('permite congelar si quedan 7 días o más (membresía ACTIVE)', () => {
    expect(canFreeze(now, utc(2026, 2, 12), 'ACTIVE', 7)).toBe(true); // exactamente 7
    expect(canFreeze(now, utc(2026, 3, 1), 'ACTIVE', 7)).toBe(true);
  });

  it('bloquea si quedan menos de 7 días', () => {
    expect(canFreeze(now, utc(2026, 2, 11), 'ACTIVE', 7)).toBe(false); // 6 días
    expect(canFreeze(now, utc(2026, 2, 5), 'ACTIVE', 7)).toBe(false); // hoy
    expect(canFreeze(now, utc(2026, 2, 1), 'ACTIVE', 7)).toBe(false); // vencida
  });

  it('bloquea si la membresía no está ACTIVE (congelada/anulada)', () => {
    expect(canFreeze(now, utc(2026, 3, 1), 'FROZEN', 7)).toBe(false);
    expect(canFreeze(now, utc(2026, 3, 1), 'CANCELLED', 7)).toBe(false);
  });
});

describe('computeRenewal (renovación mensual)', () => {
  it('si sigue vigente, encadena el nuevo período tras el vencimiento actual', () => {
    // vence 31-ene, hoy 20-ene (vigente) → inicia 1-feb, MONTH/1 → 28-feb.
    const result = computeRenewal(utc(2026, 1, 31), utc(2026, 1, 20), 'MONTH', 1);
    expect(result.startDate).toEqual(utc(2026, 2, 1));
    expect(result.endDate).toEqual(utc(2026, 2, 28));
  });

  it('si ya venció, el nuevo período arranca hoy (día del pago)', () => {
    // vence 31-may, renueva 3-jun → 3-jun a 2-jul.
    const result = computeRenewal(utc(2026, 5, 31), utc(2026, 6, 3), 'MONTH', 1);
    expect(result.startDate).toEqual(utc(2026, 6, 3));
    expect(result.endDate).toEqual(utc(2026, 7, 2));
  });
});

describe('reconcileResume (devolución de días de congelamiento no usados)', () => {
  // Caso del usuario: congela 7 el 21-dic (vigencia 20-ene → 27-ene) y reanuda el
  // mismo día → no usó ninguno → vuelve a 20-ene.
  it('reanudar el mismo día devuelve todos los días (vencimiento vuelve al original)', () => {
    const result = reconcileResume(utc(2027, 1, 27), 7, 7, utc(2026, 12, 21), utc(2026, 12, 21));
    expect(result.effectiveDays).toBe(0);
    expect(result.frozenDaysUsed).toBe(0);
    expect(result.newEndDate).toEqual(utc(2027, 1, 20));
  });

  // Usó 3 de 7: se devuelven 4 (al vencimiento y al presupuesto del período).
  it('reanudar/renovar parcial cuenta solo los días pausados y devuelve el resto', () => {
    // Congela 7 el 03-dic (vigencia 29-dic → 05-ene). Al 06-dic lleva 3 días.
    const result = reconcileResume(utc(2027, 1, 5), 7, 7, utc(2026, 12, 3), utc(2026, 12, 6));
    expect(result.effectiveDays).toBe(3);
    expect(result.frozenDaysUsed).toBe(3); // 7 pedidos, usó 3 → devuelve 4 → 7 - 4
    expect(result.newEndDate).toEqual(utc(2027, 1, 1)); // 05-ene - 4 días = 01-ene
  });

  it('si ya consumió todos los días pausados, no devuelve nada', () => {
    // Congela 7 el 03-dic; al 15-dic ya pasaron los 7 (frozenUntil 10-dic).
    const result = reconcileResume(utc(2027, 1, 5), 7, 7, utc(2026, 12, 3), utc(2026, 12, 15));
    expect(result.effectiveDays).toBe(7);
    expect(result.frozenDaysUsed).toBe(7);
    expect(result.newEndDate).toEqual(utc(2027, 1, 5));
  });

  it('acumulado: devuelve los no usados del presupuesto del período', () => {
    // frozenDaysUsed previo = 5 (una pausa de 2 + esta de 3), esta pausa pidió 3,
    // usó 1 → devuelve 2 → frozenDaysUsed 3, vencimiento -2.
    const result = reconcileResume(utc(2027, 1, 10), 5, 3, utc(2026, 12, 20), utc(2026, 12, 21));
    expect(result.effectiveDays).toBe(1);
    expect(result.frozenDaysUsed).toBe(3);
    expect(result.newEndDate).toEqual(utc(2027, 1, 8));
  });

  it('nunca cuenta días negativos (reanudar antes del inicio de la pausa)', () => {
    const result = reconcileResume(utc(2027, 1, 5), 7, 7, utc(2026, 12, 3), utc(2026, 12, 1));
    expect(result.effectiveDays).toBe(0);
    expect(result.newEndDate).toEqual(utc(2026, 12, 29)); // 05-ene - 7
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
