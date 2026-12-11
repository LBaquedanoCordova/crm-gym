import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientForm } from './client-form';

const createMutate = vi.fn();
const updateMutate = vi.fn();

vi.mock('@/lib/trpc', () => ({
  trpc: {
    useUtils: () => ({
      clients: { list: { invalidate: vi.fn() }, getById: { invalidate: vi.fn() } },
    }),
    clients: {
      create: { useMutation: () => ({ mutate: createMutate, isPending: false }) },
      update: { useMutation: () => ({ mutate: updateMutate, isPending: false }) },
    },
  },
}));

vi.mock('@/components/ui/toaster', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe('ClientForm', () => {
  beforeEach(() => {
    createMutate.mockClear();
    updateMutate.mockClear();
  });

  it('muestra los campos del cliente', () => {
    render(<ClientForm open onOpenChange={() => {}} />);
    expect(screen.getByLabelText('Nombres')).toBeInTheDocument();
    expect(screen.getByLabelText('Apellidos')).toBeInTheDocument();
    expect(screen.getByLabelText('Número de documento')).toBeInTheDocument();
  });

  it('valida campos requeridos y no envía', async () => {
    const user = userEvent.setup();
    render(<ClientForm open onOpenChange={() => {}} />);

    await user.click(screen.getByRole('button', { name: 'Crear cliente' }));

    expect(await screen.findByText('El nombre es requerido.')).toBeInTheDocument();
    expect(screen.getByText('El apellido es requerido.')).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();
  });
});
