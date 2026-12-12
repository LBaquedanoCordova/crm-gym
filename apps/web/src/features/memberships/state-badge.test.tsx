import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StateBadge } from './state-badge';

describe('StateBadge', () => {
  it('muestra la etiqueta del estado derivado', () => {
    render(<StateBadge state="EXPIRED" />);
    expect(screen.getByText('Vencida')).toBeInTheDocument();
  });

  it('muestra "Por vencer" para UPCOMING', () => {
    render(<StateBadge state="UPCOMING" />);
    expect(screen.getByText('Por vencer')).toBeInTheDocument();
  });
});
