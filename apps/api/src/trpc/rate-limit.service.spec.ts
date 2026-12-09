import { TRPCError } from '@trpc/server';
import { RateLimitService } from './rate-limit.service.js';

describe('RateLimitService', () => {
  const opts = { windowMs: 1000, max: 3 };

  it('permite hasta `max` intentos y bloquea el siguiente', () => {
    const limiter = new RateLimitService();
    expect(() => limiter.hit('k', opts)).not.toThrow();
    expect(() => limiter.hit('k', opts)).not.toThrow();
    expect(() => limiter.hit('k', opts)).not.toThrow();
    expect(() => limiter.hit('k', opts)).toThrow(TRPCError);
  });

  it('lanza TOO_MANY_REQUESTS al exceder', () => {
    const limiter = new RateLimitService();
    for (let i = 0; i < opts.max; i++) limiter.hit('k', opts);
    try {
      limiter.hit('k', opts);
      throw new Error('no lanzó');
    } catch (error) {
      expect(error).toBeInstanceOf(TRPCError);
      expect((error as TRPCError).code).toBe('TOO_MANY_REQUESTS');
    }
  });

  it('cuenta por clave de forma independiente', () => {
    const limiter = new RateLimitService();
    for (let i = 0; i < opts.max; i++) limiter.hit('a', opts);
    expect(() => limiter.hit('b', opts)).not.toThrow();
  });

  it('reinicia la cuenta al expirar la ventana', () => {
    const now = jest_like(1_000_000);
    const limiter = new RateLimitService();
    for (let i = 0; i < opts.max; i++) limiter.hit('k', opts);
    expect(() => limiter.hit('k', opts)).toThrow();
    now.advance(opts.windowMs + 1);
    expect(() => limiter.hit('k', opts)).not.toThrow();
    now.restore();
  });
});

/** Control simple del reloj (Date.now) sin depender de fake timers del runner. */
function jest_like(start: number) {
  const original = Date.now;
  let current = start;
  Date.now = () => current;
  return {
    advance: (ms: number) => {
      current += ms;
    },
    restore: () => {
      Date.now = original;
    },
  };
}
