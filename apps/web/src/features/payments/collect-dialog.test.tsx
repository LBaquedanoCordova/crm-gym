import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectDialog } from './collect-dialog';

const { cashQuery, canState } = vi.hoisted(() => ({
  cashQuery: { data: null as unknown, isLoading: false },
  canState: { discount: false },
}));
const collectMutate = vi.fn();

vi.mock('@/lib/trpc', () => ({
  trpc: {
    useUtils: () => ({
      clients: { invalidate: vi.fn() },
      memberships: { list: { invalidate: vi.fn() } },
      cash: { current: { invalidate: vi.fn() } },
    }),
    plans: {
      list: {
        useQuery: () => ({
          data: [
            {
              id: 'plan-1',
              name: 'Mensual',
              price: 120,
              isActive: true,
              durationLabel: '1 mes',
              durationUnit: 'MONTH',
              durationValue: 1,
            },
          ],
        }),
      },
    },
    cash: { current: { useQuery: () => cashQuery } },
    payments: {
      collect: { useMutation: () => ({ mutate: collectMutate, isPending: false }) },
    },
  },
}));

vi.mock('@/features/auth/use-can', () => ({
  useCan: () => (action: string) => (action === 'membership:discount' ? canState.discount : false),
}));
vi.mock('@/components/ui/toaster', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}));

describe('CollectDialog', () => {
  beforeEach(() => {
    collectMutate.mockClear();
    cashQuery.data = null;
    canState.discount = false;
  });

  it('pide abrir la caja cuando no hay un turno abierto', () => {
    cashQuery.data = null;
    render(
      <CollectDialog
        clientId="c-1"
        clientName="Ana Pérez"
        operation="ASSIGN"
        open
        onOpenChange={() => {}}
      />,
    );
    expect(
      screen.getByText('No hay una caja abierta. Abre la caja para poder cobrar.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ir a Caja')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  });

  it('muestra el formulario de cobro cuando la caja está abierta', () => {
    cashQuery.data = { session: { id: 's-1' } };
    render(
      <CollectDialog
        clientId="c-1"
        clientName="Ana Pérez"
        operation="ASSIGN"
        open
        onOpenChange={() => {}}
      />,
    );
    expect(screen.getByText('Plan')).toBeInTheDocument();
    expect(screen.getByText('Medio de pago')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeInTheDocument();
  });

  it('al activar y desactivar "Aplicar descuento" se limpian los campos y se puede continuar', () => {
    cashQuery.data = { session: { id: 's-1' } };
    canState.discount = true;
    render(
      <CollectDialog
        clientId="c-1"
        clientName="Ana Pérez"
        operation="ASSIGN"
        open
        onOpenChange={() => {}}
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Aplicar descuento' });
    // Activar: aparecen los campos de descuento.
    fireEvent.click(checkbox);
    expect(screen.getByText('Porcentaje (%)')).toBeInTheDocument();
    // Desactivar: desaparecen y el botón sigue disponible para continuar.
    fireEvent.click(checkbox);
    expect(screen.queryByText('Porcentaje (%)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
  });
});
