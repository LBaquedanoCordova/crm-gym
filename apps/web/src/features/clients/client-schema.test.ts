import { describe, expect, it } from 'vitest';
import { createClientSchema } from '@crm-gym/shared';

const base = {
  firstName: 'Ana',
  lastName: 'Vega',
  documentType: 'DNI' as const,
  documentNumber: '40123456',
};

describe('createClientSchema · fecha de nacimiento', () => {
  it('rechaza una fecha de nacimiento futura', () => {
    const future = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const result = createClientSchema.safeParse({ ...base, birthDate: future });
    expect(result.success).toBe(false);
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
