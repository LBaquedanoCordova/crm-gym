import { describe, expect, it } from 'vitest';
import {
  buildWaMeUrl,
  renderManualAtRisk,
  renderManualExpiring,
  renderMessage,
  renderPaymentConfirmation,
  renderReminder,
  renderWelcome,
  toWaMePhone,
} from './message-templates.js';

describe('toWaMePhone', () => {
  it('antepone el código de país a un celular de 9 dígitos', () => {
    expect(toWaMePhone('987654321')).toBe('51987654321');
  });

  it('ignora separadores y espacios', () => {
    expect(toWaMePhone('987 654 321')).toBe('51987654321');
  });

  it('respeta un número que ya trae código de país (11 dígitos)', () => {
    expect(toWaMePhone('51987654321')).toBe('51987654321');
  });

  it('devuelve null si no hay suficientes dígitos', () => {
    expect(toWaMePhone('1234')).toBeNull();
    expect(toWaMePhone('')).toBeNull();
    expect(toWaMePhone(null)).toBeNull();
    expect(toWaMePhone(undefined)).toBeNull();
  });
});

describe('buildWaMeUrl', () => {
  it('construye el enlace con el texto encodeado', () => {
    const url = buildWaMeUrl('987654321', 'Hola mundo');
    expect(url).toBe('https://wa.me/51987654321?text=Hola%20mundo');
  });

  it('devuelve null si el teléfono no es válido', () => {
    expect(buildWaMeUrl(null, 'x')).toBeNull();
  });
});

describe('render de mensajes', () => {
  it('bienvenida incluye nombre y gimnasio', () => {
    const text = renderWelcome({ clientName: 'Ana Vega', gymName: 'Gym Demo' });
    expect(text).toContain('Ana Vega');
    expect(text).toContain('Gym Demo');
  });

  it('confirmación de pago incluye monto formateado y recibo', () => {
    const text = renderPaymentConfirmation({
      clientName: 'Ana',
      planName: 'Mensual',
      amount: 100,
      endDate: '2026-12-31',
      receiptNumber: 42,
    });
    expect(text).toContain('S/ 100.00');
    expect(text).toContain('Mensual');
    expect(text).toContain('42');
    expect(text).toContain('2026-12-31');
  });

  it('recordatorio usa lenguaje natural según los días restantes', () => {
    expect(
      renderReminder({ clientName: 'A', planName: 'P', endDate: '2026-12-31', daysLeft: 0 }),
    ).toContain('hoy');
    expect(
      renderReminder({ clientName: 'A', planName: 'P', endDate: '2026-12-31', daysLeft: 1 }),
    ).toContain('mañana');
    expect(
      renderReminder({ clientName: 'A', planName: 'P', endDate: '2026-12-31', daysLeft: 7 }),
    ).toContain('en 7 días');
  });

  it('renderMessage despacha por tipo', () => {
    expect(renderMessage('WELCOME', { clientName: 'A', gymName: 'G' })).toContain('bienvenida');
    expect(
      renderMessage('EXPIRATION_REMINDER', {
        clientName: 'A',
        planName: 'P',
        endDate: '2026-12-31',
        daysLeft: 7,
      }),
    ).toContain('vence');
  });

  it('plantillas manuales (wa.me) diferencian por vencer, moroso y en riesgo', () => {
    expect(
      renderManualExpiring({ clientName: 'A', planName: 'P', endDate: '2026-12-31' }),
    ).toContain('por vencer');
    expect(renderManualAtRisk({ clientName: 'A' })).toContain('extrañamos');
  });
});
