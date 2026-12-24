import { computeAbandonmentRisk, validateAccess } from './access-rules.js';

describe('validateAccess', () => {
  it('permite el ingreso con membresía vigente (activa, por vencer o congelada)', () => {
    expect(validateAccess('ACTIVE').result).toBe('ALLOWED');
    expect(validateAccess('UPCOMING').result).toBe('ALLOWED');
    expect(validateAccess('FROZEN').result).toBe('ALLOWED');
  });

  it('marca GRACE dentro del período de gracia (recepción decide)', () => {
    expect(validateAccess('GRACE').result).toBe('GRACE');
  });

  it('deniega vencida, anulada o sin membresía', () => {
    expect(validateAccess('EXPIRED').result).toBe('DENIED');
    expect(validateAccess('CANCELLED').result).toBe('DENIED');
    expect(validateAccess('NONE').result).toBe('DENIED');
  });
});

describe('computeAbandonmentRisk', () => {
  const now = new Date('2026-12-12T12:00:00Z');

  it('no está en riesgo si asistió hace menos del umbral', () => {
    const last = new Date('2026-12-09T12:00:00Z'); // hace 3 días
    const risk = computeAbandonmentRisk(last, now);
    expect(risk.atRisk).toBe(false);
    expect(risk.daysSinceLast).toBe(3);
  });

  it('está en riesgo a los 7 días sin asistir', () => {
    const last = new Date('2026-12-05T12:00:00Z'); // hace 7 días
    const risk = computeAbandonmentRisk(last, now);
    expect(risk.atRisk).toBe(true);
    expect(risk.daysSinceLast).toBe(7);
  });

  it('está en riesgo si nunca asistió', () => {
    const risk = computeAbandonmentRisk(null, now);
    expect(risk.atRisk).toBe(true);
    expect(risk.daysSinceLast).toBeNull();
  });
});
