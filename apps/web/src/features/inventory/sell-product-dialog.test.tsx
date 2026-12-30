import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SellProductDialog } from './sell-product-dialog';

const { productsQuery, cashQuery, sellMutate, moduleState } = vi.hoisted(() => ({
  productsQuery: { data: [] as unknown[] },
  cashQuery: { data: null as unknown, isLoading: false },
  sellMutate: vi.fn(),
  moduleState: { billing: false },
}));

vi.mock('@/lib/trpc', () => ({
  trpc: {
    useUtils: () => ({
      inventory: { products: { list: { invalidate: vi.fn() } } },
      cash: { current: { invalidate: vi.fn() } },
      billing: { invoices: { list: { invalidate: vi.fn() } } },
    }),
    inventory: {
      products: { list: { useQuery: () => productsQuery } },
      sell: { useMutation: () => ({ mutate: sellMutate, isPending: false }) },
    },
    cash: { current: { useQuery: () => cashQuery } },
    clients: { list: { useQuery: () => ({ data: undefined }) } },
  },
}));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to, onClick }: { children: ReactNode; to: string; onClick?: () => void }) => (
    <a href={to} onClick={onClick}>
      {children}
    </a>
  ),
}));

vi.mock('@/features/auth/use-can', () => ({ useCan: () => () => true }));
vi.mock('@/features/platform/use-active-modules', () => ({
  useModuleEnabled: (m: string) => (m === 'billing' ? moduleState.billing : true),
}));
vi.mock('@/components/ui/toaster', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/use-debounce', () => ({ useDebounce: (v: string) => v }));
// El recibo se prueba aparte; aquí sólo interesa el diálogo de venta.
vi.mock('./sale-receipt-dialog', () => ({ SaleReceiptDialog: () => null }));

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 'prod-1',
    name: 'Agua 500ml',
    price: 3,
    stock: 2,
    lowStockThreshold: 0,
    isActive: true,
    lowStock: false,
    ...overrides,
  };
}

const CASH_OPEN = { session: { id: 's-1' }, summary: {}, payments: [], expenses: [] };

describe('SellProductDialog', () => {
  beforeEach(() => {
    productsQuery.data = [product()];
    cashQuery.data = CASH_OPEN;
    cashQuery.isLoading = false;
    moduleState.billing = false;
    sellMutate.mockClear();
  });

  it('mientras carga la caja no muestra ni la alerta ni el catálogo (skeleton)', () => {
    cashQuery.data = null;
    cashQuery.isLoading = true;
    render(<SellProductDialog open onOpenChange={vi.fn()} />);

    expect(screen.queryByText(/No hay una caja abierta/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  });

  it('sin caja abierta invita a abrirla y no deja vender', () => {
    cashQuery.data = null;
    cashQuery.isLoading = false;
    render(<SellProductDialog open onOpenChange={vi.fn()} />);

    expect(screen.getByText(/No hay una caja abierta/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Caja' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  });

  it('solo lista productos activos con stock; excluye agotados e inactivos', () => {
    productsQuery.data = [
      product(),
      product({ id: 'p-out', name: 'Proteína', stock: 0 }),
      product({ id: 'p-off', name: 'Creatina', isActive: false }),
    ];
    render(<SellProductDialog open onOpenChange={vi.fn()} />);

    expect(screen.getByText('Agua 500ml')).toBeInTheDocument();
    expect(screen.queryByText('Proteína')).not.toBeInTheDocument();
    expect(screen.queryByText('Creatina')).not.toBeInTheDocument();
  });

  it('topa la cantidad al stock y acumula el total (pago seguro: precio del sistema)', () => {
    render(<SellProductDialog open onOpenChange={vi.fn()} />);
    const add = screen.getByRole('button', { name: 'Agregar uno de Agua 500ml' });

    // Continuar deshabilitado sin ítems.
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    fireEvent.click(add); // qty 1
    fireEvent.click(add); // qty 2 = stock → tope
    expect(add).toBeDisabled();
    // Total = precio(3) × 2 = 6.
    expect(screen.getByText(/S\/\s?6/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
  });

  it('sin cliente con documento avisa que se emitirá recibo interno, no boleta', () => {
    moduleState.billing = true; // módulo activo, pero sin cliente → recibo interno
    render(<SellProductDialog open onOpenChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Agregar uno de Agua 500ml' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(screen.getByText(/Se emitirá recibo interno/)).toBeInTheDocument();
    expect(screen.queryByText(/Se emitirá boleta electrónica/)).not.toBeInTheDocument();
  });
});
