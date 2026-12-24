import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckinPage } from './checkin-page';

const lookupFetch = vi.fn();
const candidateFetch = vi.fn();
const checkinMutate = vi.fn();
const { recentQuery } = vi.hoisted(() => ({
  recentQuery: { data: [] as unknown[] },
}));

vi.mock('@/lib/trpc', () => ({
  trpc: {
    useUtils: () => ({
      access: {
        lookup: { fetch: lookupFetch },
        candidate: { fetch: candidateFetch },
        recent: { invalidate: vi.fn() },
      },
    }),
    clients: { list: { useQuery: () => ({ data: { items: [] }, isFetching: false }) } },
    access: {
      recent: { useQuery: () => recentQuery },
      checkin: { useMutation: () => ({ mutate: checkinMutate, isPending: false }) },
    },
  },
}));

vi.mock('@/components/ui/toaster', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('CheckinPage', () => {
  beforeEach(() => {
    lookupFetch.mockReset();
    candidateFetch.mockReset();
    checkinMutate.mockReset();
    recentQuery.data = [];
  });

  it('ofrece ingreso por código QR y por búsqueda manual', () => {
    render(<CheckinPage />);
    expect(screen.getByText('Código de acceso (QR)')).toBeInTheDocument();
    expect(screen.getByText('Búsqueda manual')).toBeInTheDocument();
  });

  it('muestra el estado de acceso tras validar un código', async () => {
    lookupFetch.mockResolvedValue({
      client: {
        id: 'c-1',
        firstName: 'Ana',
        lastName: 'Pérez',
        documentType: 'DNI',
        documentNumber: '12345678',
      },
      membership: {
        id: 'm-1',
        planName: 'Mensual',
        endDate: new Date('2026-01-01'),
        state: 'EXPIRED',
      },
      decision: { result: 'DENIED', message: 'Membresía vencida. Renueva para ingresar.' },
    });
    const user = userEvent.setup();
    render(<CheckinPage />);

    await user.type(screen.getByLabelText('Escanea el carné o ingresa el código'), 'ABC123');
    await user.click(screen.getByRole('button', { name: 'Validar' }));

    expect(await screen.findByText('Acceso denegado')).toBeInTheDocument();
    expect(screen.getByText('Membresía vencida. Renueva para ingresar.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar intento' })).toBeInTheDocument();
  });

  it('lista los ingresos de hoy', () => {
    recentQuery.data = [
      {
        id: 'a-1',
        clientName: 'Ana Pérez',
        documentNumber: '12345678',
        checkedInAt: new Date('2026-12-12T10:00:00Z'),
        resultLabel: 'Permitido',
      },
    ];
    render(<CheckinPage />);
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
    expect(screen.getByText('Permitido')).toBeInTheDocument();
  });
});
