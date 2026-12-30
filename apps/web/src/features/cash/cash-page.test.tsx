import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CashPage } from './cash-page';

const { currentQuery, historyQuery, voidPaymentMutate, voidSaleMutate, canState } = vi.hoisted(
  () => ({
    currentQuery: { data: null as unknown, isLoading: false },
    historyQuery: { data: { items: [] as unknown[] } },
    voidPaymentMutate: vi.fn(),
    voidSaleMutate: vi.fn(),
    canState: { allowed: new Set<string>() },
  }),
);

vi.mock('@/lib/trpc', () => {
  const mutationStub = () => ({ mutate: vi.fn(), isPending: false });
  return {
    trpc: {
      useUtils: () => ({
        cash: { current: { invalidate: vi.fn() }, history: { invalidate: vi.fn() } },
        inventory: { products: { list: { invalidate: vi.fn() } } },
        billing: { invoices: { list: { invalidate: vi.fn() } } },
      }),
      cash: {
        current: { useQuery: () => currentQuery },
        history: { useQuery: () => historyQuery },
        open: { useMutation: mutationStub },
        close: { useMutation: mutationStub },
        expense: { useMutation: mutationStub },
      },
      payments: {
        void: { useMutation: () => ({ mutate: voidPaymentMutate, isPending: false }) },
      },
      inventory: {
        void: { useMutation: () => ({ mutate: voidSaleMutate, isPending: false }) },
      },
    },
  };
});

// Por defecto todos los permisos concedidos; los tests de gating acotan `canState`.
vi.mock('@/features/auth/use-can', () => ({
  useCan: () => (action: string) => canState.allowed.size === 0 || canState.allowed.has(action),
}));
vi.mock('@/components/ui/toaster', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/** Pago de membresía listado en el turno (para los fixtures de la tabla de cobros). */
function membershipPayment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p-mem',
    receiptNumber: 1,
    amount: 100,
    method: 'CASH',
    methodLabel: 'Efectivo',
    status: 'COMPLETED',
    kind: 'MEMBERSHIP',
    conceptLabel: 'Mensual',
    clientId: 'c-1',
    clientName: 'Carlos Ramírez',
    planName: 'Mensual',
    collectedByName: 'Rosa Recepción',
    voidedByName: null,
    voidReason: null,
    voidedAt: null,
    createdAt: new Date('2026-12-12T09:00:00Z'),
    ...overrides,
  };
}

/** Venta de productos listada en el turno (kind=PRODUCT). */
function productPayment(overrides: Record<string, unknown> = {}) {
  return membershipPayment({
    id: 'p-prod',
    receiptNumber: 2,
    kind: 'PRODUCT',
    conceptLabel: 'Venta de productos',
    clientName: null,
    planName: null,
    ...overrides,
  });
}

function openSessionWith(payments: unknown[]) {
  return {
    session: { id: 's-1', openedAt: new Date('2026-12-12T08:00:00Z'), openedByName: 'Ana' },
    summary: {
      openingAmount: 0,
      totalsByMethod: { CASH: 100, YAPE: 0, PLIN: 0 },
      totalCollected: 100,
      cashCollected: 100,
      digitalCollected: 0,
      totalExpenses: 0,
      expectedCash: 100,
    },
    payments,
    expenses: [],
  };
}

describe('CashPage', () => {
  beforeEach(() => {
    currentQuery.data = null;
    historyQuery.data = { items: [] };
    canState.allowed = new Set();
    voidPaymentMutate.mockClear();
    voidSaleMutate.mockClear();
  });

  afterEach(() => {
    canState.allowed = new Set();
  });

  it('invita a abrir la caja cuando no hay turno abierto', () => {
    currentQuery.data = null;
    render(<CashPage />);
    expect(screen.getByText(/No hay una caja abierta/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir caja' })).toBeInTheDocument();
  });

  it('muestra el arqueo del turno abierto (esperado y totales por método)', () => {
    currentQuery.data = {
      session: { id: 's-1', openedAt: new Date('2026-12-12T08:00:00Z'), openedByName: 'Ana' },
      summary: {
        openingAmount: 100,
        totalsByMethod: { CASH: 50, YAPE: 20, PLIN: 0 },
        totalCollected: 70,
        cashCollected: 50,
        digitalCollected: 20,
        totalExpenses: 10,
        expectedCash: 140,
      },
      payments: [],
      expenses: [],
    };
    render(<CashPage />);

    expect(screen.getByText('Efectivo esperado')).toBeInTheDocument();
    expect(screen.getByText('Cerrar caja')).toBeInTheDocument();
    expect(screen.getByText('Registrar egreso')).toBeInTheDocument();
    // Esperado = apertura(100) + efectivo(50) − egresos(10) = 140.
    expect(screen.getByText(/140/)).toBeInTheDocument();
  });

  it('muestra quién cobró y el concepto en los cobros del turno', () => {
    currentQuery.data = openSessionWith([membershipPayment(), productPayment()]);
    render(<CashPage />);

    expect(screen.getByRole('columnheader', { name: 'Cobró' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Concepto' })).toBeInTheDocument();
    expect(screen.getAllByText('Rosa Recepción')).toHaveLength(2);
    // El concepto distingue la venta de productos de la membresía.
    expect(screen.getByText('Venta de productos')).toBeInTheDocument();
    expect(screen.getByText('Mensual')).toBeInTheDocument();
  });

  it('anular una venta (kind=PRODUCT) enruta a inventory.void con el diálogo de venta', async () => {
    currentQuery.data = openSessionWith([productPayment()]);
    render(<CashPage />);

    fireEvent.click(screen.getByRole('button', { name: /Anular/ }));
    // El diálogo deja claro que es una anulación de venta (restaura stock).
    expect(screen.getByRole('heading', { name: 'Anular venta' })).toBeInTheDocument();
    expect(screen.getByText(/stock vendido se devuelve al inventario/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), {
      target: { value: 'Producto devuelto' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anular venta' }));

    await waitFor(() =>
      expect(voidSaleMutate).toHaveBeenCalledWith({
        paymentId: 'p-prod',
        reason: 'Producto devuelto',
      }),
    );
    expect(voidPaymentMutate).not.toHaveBeenCalled();
  });

  it('anular un cobro de membresía enruta a payments.void', async () => {
    currentQuery.data = openSessionWith([membershipPayment()]);
    render(<CashPage />);

    fireEvent.click(screen.getByRole('button', { name: /Anular/ }));
    expect(screen.getByRole('heading', { name: 'Anular pago' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Motivo de la anulación'), {
      target: { value: 'Cobro duplicado' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anular pago' }));

    await waitFor(() =>
      expect(voidPaymentMutate).toHaveBeenCalledWith({
        paymentId: 'p-mem',
        reason: 'Cobro duplicado',
      }),
    );
    expect(voidSaleMutate).not.toHaveBeenCalled();
  });

  it('recepción (puede vender pero no gestionar) no ve el botón de anular la venta', () => {
    // Permisos de recepción para inventario: lee y vende, pero no product:update ni payment:void.
    canState.allowed = new Set(['cash:open', 'cash:close', 'cash:expense', 'product:sell']);
    currentQuery.data = openSessionWith([productPayment()]);
    render(<CashPage />);

    expect(screen.queryByRole('button', { name: /Anular/ })).not.toBeInTheDocument();
  });
});
