import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CashPage } from './cash-page';

const { currentQuery, historyQuery } = vi.hoisted(() => ({
  currentQuery: { data: null as unknown, isLoading: false },
  historyQuery: { data: { items: [] as unknown[] } },
}));

vi.mock('@/lib/trpc', () => {
  const mutationStub = () => ({ mutate: vi.fn(), isPending: false });
  return {
    trpc: {
      useUtils: () => ({
        cash: { current: { invalidate: vi.fn() }, history: { invalidate: vi.fn() } },
      }),
      cash: {
        current: { useQuery: () => currentQuery },
        history: { useQuery: () => historyQuery },
        open: { useMutation: mutationStub },
        close: { useMutation: mutationStub },
        expense: { useMutation: mutationStub },
      },
      payments: { void: { useMutation: mutationStub } },
    },
  };
});

vi.mock('@/features/auth/use-can', () => ({ useCan: () => () => true }));
vi.mock('@/components/ui/toaster', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('CashPage', () => {
  beforeEach(() => {
    currentQuery.data = null;
    historyQuery.data = { items: [] };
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

  it('muestra quién cobró en los cobros del turno', () => {
    currentQuery.data = {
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
      payments: [
        {
          id: 'p-1',
          receiptNumber: 1,
          amount: 100,
          method: 'CASH',
          methodLabel: 'Efectivo',
          status: 'COMPLETED',
          clientId: 'c-1',
          clientName: 'Carlos Ramírez',
          planName: 'Mensual',
          collectedByName: 'Rosa Recepción',
          voidedByName: null,
          voidReason: null,
          voidedAt: null,
          createdAt: new Date('2026-12-12T09:00:00Z'),
        },
      ],
      expenses: [],
    };
    render(<CashPage />);

    expect(screen.getByRole('columnheader', { name: 'Cobró' })).toBeInTheDocument();
    expect(screen.getByText('Rosa Recepción')).toBeInTheDocument();
  });
});
