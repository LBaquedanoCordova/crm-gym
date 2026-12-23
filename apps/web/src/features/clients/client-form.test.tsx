import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientForm } from './client-form';

/** Cliente de ejemplo para el modo edición. */
const editClient = {
  id: '11111111-1111-1111-1111-111111111111',
  code: 'C-0001',
  firstName: 'María',
  lastName: 'Flores',
  documentType: 'DNI',
  documentNumber: '40123456',
  phone: null,
  email: null,
  birthDate: '1990-05-20',
  isActive: true,
} as unknown as ComponentProps<typeof ClientForm>['client'];

const createMutate = vi.fn();
const updateMutate = vi.fn();

vi.mock('@/lib/trpc', () => ({
  trpc: {
    useUtils: () => ({
      clients: { invalidate: vi.fn() },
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

  it('en alta el número de documento es editable', () => {
    render(<ClientForm open onOpenChange={() => {}} />);
    expect(screen.getByLabelText('Número de documento')).toBeEnabled();
  });

  it('en edición el documento está deshabilitado y ningún campo queda enfocado', () => {
    render(<ClientForm open onOpenChange={() => {}} client={editClient} />);

    expect(screen.getByLabelText('Número de documento')).toBeDisabled();
    expect(screen.getByLabelText('Nombres')).not.toHaveFocus();
  });
});
