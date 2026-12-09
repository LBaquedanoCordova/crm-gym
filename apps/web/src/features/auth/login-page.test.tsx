import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './login-page';

const mutateAsync = vi.fn().mockResolvedValue({ user: {} });
const navigate = vi.fn();

// El formulario se prueba aislado: se simulan los hooks de router y de auth.
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useSearch: () => ({}),
}));

vi.mock('./use-auth', () => ({
  useLogin: () => ({ mutateAsync, isPending: false, isError: false, error: null }),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    mutateAsync.mockClear();
    navigate.mockClear();
  });

  it('muestra los campos de gimnasio, correo y contraseña', () => {
    render(<LoginPage />);
    expect(screen.getByLabelText('Gimnasio')).toBeInTheDocument();
    expect(screen.getByLabelText('Correo')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  });

  it('valida campos vacíos y no envía', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('El gimnasio es requerido.')).toBeInTheDocument();
    expect(screen.getByText('Correo inválido.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña es requerida.')).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('envía las credenciales y navega al éxito', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Gimnasio'), 'demo-gym');
    await user.type(screen.getByLabelText('Correo'), 'owner@demo.com');
    await user.type(screen.getByLabelText('Contraseña'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(mutateAsync).toHaveBeenCalledWith({
      tenantSlug: 'demo-gym',
      email: 'owner@demo.com',
      password: 'Password123!',
    });
    expect(navigate).toHaveBeenCalledWith({ to: '/' });
  });
});
