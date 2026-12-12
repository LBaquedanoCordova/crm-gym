import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider, useTheme } from './theme-provider';

function Consumer() {
  const { theme, toggle } = useTheme();
  return (
    <>
      <span>tema:{theme}</span>
      <button onClick={toggle}>toggle</button>
    </>
  );
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    localStorage.setItem('crm-theme', 'light');
    document.documentElement.classList.remove('dark');
  });

  it('alterna el tema y lo persiste en localStorage', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Consumer />
      </ThemeProvider>,
    );

    expect(screen.getByText('tema:light')).toBeInTheDocument();

    await user.click(screen.getByText('toggle'));

    expect(screen.getByText('tema:dark')).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('crm-theme')).toBe('dark');
  });
});
