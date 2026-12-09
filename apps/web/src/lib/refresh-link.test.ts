import { observable } from '@trpc/server/observable';
import { TRPCClientError } from '@trpc/client';
import { createRefreshLink } from './refresh-link';

function unauthorizedError(): TRPCClientError<never> {
  const err = new TRPCClientError<never>('No autorizado');
  (err as unknown as { data: unknown }).data = { code: 'UNAUTHORIZED' };
  return err;
}

function makeOp(path: string) {
  return { id: 1, type: 'query', path, input: undefined, context: {}, signal: null } as never;
}

type NextFn = Parameters<ReturnType<ReturnType<typeof createRefreshLink>>>[0]['next'];

function runLink(
  link: ReturnType<typeof createRefreshLink>,
  op: ReturnType<typeof makeOp>,
  next: NextFn,
): Promise<unknown[]> {
  const operationLink = link({} as never);
  return new Promise((resolve, reject) => {
    const results: unknown[] = [];
    operationLink({ op, next }).subscribe({
      next: (v) => results.push(v),
      error: reject,
      complete: () => resolve(results),
    });
  });
}

describe('createRefreshLink', () => {
  it('ante UNAUTHORIZED refresca una vez y reintenta la operación', async () => {
    let calls = 0;
    const next: NextFn = () =>
      observable((observer) => {
        calls += 1;
        if (calls === 1) {
          observer.error(unauthorizedError());
        } else {
          observer.next({ result: { type: 'data', data: 'ok' } } as never);
          observer.complete();
        }
        return () => {};
      });
    const refresh = vi.fn().mockResolvedValue(undefined);
    const onRefreshFailed = vi.fn();

    const results = await runLink(
      createRefreshLink({ refresh, onRefreshFailed }),
      makeOp('users.list'),
      next,
    );

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onRefreshFailed).not.toHaveBeenCalled();
    expect(calls).toBe(2);
    expect(results).toHaveLength(1);
  });

  it('si el refresh falla, invoca onRefreshFailed y propaga el error', async () => {
    const next: NextFn = () =>
      observable((observer) => {
        observer.error(unauthorizedError());
        return () => {};
      });
    const refresh = vi.fn().mockRejectedValue(new Error('refresh failed'));
    const onRefreshFailed = vi.fn();

    await expect(
      runLink(createRefreshLink({ refresh, onRefreshFailed }), makeOp('users.list'), next),
    ).rejects.toBeDefined();
    expect(onRefreshFailed).toHaveBeenCalledTimes(1);
  });

  it('no refresca para operaciones del router auth (evita recursión)', async () => {
    const next = vi.fn(() =>
      observable((observer) => {
        observer.error(unauthorizedError());
        return () => {};
      }),
    ) as unknown as NextFn;
    const refresh = vi.fn();

    await expect(
      runLink(createRefreshLink({ refresh, onRefreshFailed: vi.fn() }), makeOp('auth.login'), next),
    ).rejects.toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});
