import { buildBoletaPayload, formatInvoiceNumber } from './boleta-format.js';

const baseInput = {
  series: 'B001',
  number: 7,
  issueDate: new Date('2026-12-26T15:00:00.000Z'),
  emitter: { ruc: '20123456789', legalName: 'Gimnasio Demo S.A.C.' },
  customer: { documentType: 'DNI' as const, documentNumber: '40123456', name: 'Carlos Ramírez' },
  lines: [{ description: 'Agua 625ml', quantity: 2, unitPrice: 2.5 }],
};

describe('buildBoletaPayload', () => {
  it('desglosa el total con IGV incluido en base gravada + IGV (18%)', () => {
    const boleta = buildBoletaPayload(baseInput);
    expect(boleta.total).toBe(5);
    expect(boleta.taxableAmount).toBe(4.24); // 5 / 1.18
    expect(boleta.igv).toBe(0.76); // 5 - 4.24
    expect(boleta.taxableAmount + boleta.igv).toBeCloseTo(boleta.total, 2);
  });

  it('calcula el subtotal por línea (precio unitario × cantidad)', () => {
    const boleta = buildBoletaPayload({
      ...baseInput,
      lines: [
        { description: 'Agua', quantity: 2, unitPrice: 2.5 },
        { description: 'Barra proteica', quantity: 1, unitPrice: 6 },
      ],
    });
    expect(boleta.lines[0].lineTotal).toBe(5);
    expect(boleta.lines[1].lineTotal).toBe(6);
    expect(boleta.total).toBe(11);
  });

  it('marca el comprobante como boleta (03) y la moneda en soles', () => {
    const boleta = buildBoletaPayload(baseInput);
    expect(boleta.documentType).toBe('03');
    expect(boleta.currency).toBe('PEN');
    expect(boleta.issueDate).toBe('2026-12-26');
  });
});

describe('formatInvoiceNumber', () => {
  it('formatea serie-número con 8 dígitos', () => {
    expect(formatInvoiceNumber('B001', 7)).toBe('B001-00000007');
  });
});
