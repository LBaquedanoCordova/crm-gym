import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const whoami = vi.fn();

vi.mock('@/lib/trpc', () => ({
  trpc: { users: { whoami: { useQuery: () => whoami() } } },
}));

import { useCan } from './use-can';

describe('useCan (guard RBAC del frontend)', () => {
  it('recepción puede gestionar clientes pero no usuarios ni auditoría', () => {
    whoami.mockReturnValue({ data: { role: 'RECEPTIONIST' } });
    const { result } = renderHook(() => useCan());
    expect(result.current('client:read')).toBe(true);
    expect(result.current('membership:assign')).toBe(true);
    expect(result.current('user:read')).toBe(false);
    expect(result.current('audit:read')).toBe(false);
    expect(result.current('membership:discount')).toBe(false);
  });

  it('sin sesión no permite ninguna acción', () => {
    whoami.mockReturnValue({ data: undefined });
    const { result } = renderHook(() => useCan());
    expect(result.current('client:read')).toBe(false);
  });
});
