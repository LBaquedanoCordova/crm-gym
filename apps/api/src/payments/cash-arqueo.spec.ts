import { computeArqueo, summarizeSession, type SummaryPayment } from './cash-arqueo.js';

const p = (
  method: SummaryPayment['method'],
  amount: number,
  status: SummaryPayment['status'] = 'COMPLETED',
): SummaryPayment => ({
  method,
  amount,
  status,
});

describe('summarizeSession', () => {
  it('suma por medio de pago e ignora los pagos anulados', () => {
    const summary = summarizeSession({
      openingAmount: 100,
      payments: [p('CASH', 50), p('YAPE', 30), p('PLIN', 20), p('CASH', 40, 'VOIDED')],
      expenses: [],
    });
    expect(summary.totalsByMethod.CASH).toBe(50); // el de 40 está anulado
    expect(summary.totalsByMethod.YAPE).toBe(30);
    expect(summary.totalsByMethod.PLIN).toBe(20);
    expect(summary.totalCollected).toBe(100);
  });

  it('separa efectivo de digital y calcula el efectivo esperado', () => {
    const summary = summarizeSession({
      openingAmount: 100,
      payments: [p('CASH', 80), p('YAPE', 50)],
      expenses: [{ amount: 30 }],
    });
    expect(summary.cashCollected).toBe(80);
    expect(summary.digitalCollected).toBe(50);
    expect(summary.totalExpenses).toBe(30);
    // esperado = apertura(100) + efectivo(80) − egresos(30); el digital no entra al cajón.
    expect(summary.expectedCash).toBe(150);
  });

  it('redondea a 2 decimales (soles)', () => {
    const summary = summarizeSession({
      openingAmount: 0,
      payments: [p('CASH', 10.1), p('CASH', 20.2)],
      expenses: [{ amount: 0.1 }],
    });
    expect(summary.cashCollected).toBe(30.3);
    expect(summary.expectedCash).toBe(30.2);
  });

  it('sin movimientos, el esperado es el monto de apertura', () => {
    const summary = summarizeSession({ openingAmount: 200, payments: [], expenses: [] });
    expect(summary.expectedCash).toBe(200);
    expect(summary.totalCollected).toBe(0);
  });
});

describe('computeArqueo', () => {
  it('cuadra cuando el contado coincide con el esperado', () => {
    expect(computeArqueo(150, 150).difference).toBe(0);
  });

  it('detecta sobrante (contado > esperado)', () => {
    expect(computeArqueo(150, 160).difference).toBe(10);
  });

  it('detecta faltante (contado < esperado)', () => {
    expect(computeArqueo(150, 140).difference).toBe(-10);
  });
});
