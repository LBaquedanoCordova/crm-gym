import { describe, expect, it } from 'vitest';
import { createClientSchema } from '@crm-gym/shared';

const base = {
  firstName: 'Ana',
  lastName: 'Vega',
  documentType: 'DNI' as const,
  documentNumber: '40123456',
};

/** 'YYYY-MM-DD' de hoy en Lima (debe coincidir con la regla del schema). */
function limaTodayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
}

describe('createClientSchema · fecha de nacimiento', () => {
  it('rechaza una fecha de nacimiento futura', () => {
    const future = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const result = createClientSchema.safeParse({ ...base, birthDate: future });
    expect(result.success).toBe(false);
  });

  it('rechaza mañana en zona de Lima', () => {
    const tomorrow = new Date(`${limaTodayYmd()}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const result = createClientSchema.safeParse({ ...base, birthDate: tomorrow });
    expect(result.success).toBe(false);
  });

  it('acepta hoy en zona de Lima', () => {
    const today = new Date(`${limaTodayYmd()}T00:00:00Z`);
    const result = createClientSchema.safeParse({ ...base, birthDate: today });
    expect(result.success).toBe(true);
  });

  it('acepta una fecha de nacimiento pasada', () => {
    const result = createClientSchema.safeParse({ ...base, birthDate: new Date('1990-05-20') });
    expect(result.success).toBe(true);
  });

  it('acepta omitir la fecha de nacimiento', () => {
    const result = createClientSchema.safeParse(base);
    expect(result.success).toBe(true);
  });
});
