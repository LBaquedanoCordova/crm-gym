import { Injectable } from '@nestjs/common';
import { TRPCError } from '@trpc/server';

export interface RateLimitOptions {
  /** Ventana en milisegundos. */
  windowMs: number;
  /** Máximo de intentos permitidos dentro de la ventana. */
  max: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Rate limiting de la capa tRPC (el ThrottlerGuard de Nest no cubre el middleware
 * Express de `/trpc`). Ventana fija en memoria por clave (p. ej. `login:<ip>`).
 *
 * Fase 0: instancia única (store en memoria). Fase 5: reemplazar por un store
 * distribuido (Redis/pg) cuando haya múltiples instancias.
 */
@Injectable()
export class RateLimitService {
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  /** Registra un intento para `key`; lanza TOO_MANY_REQUESTS (429) si excede `max`. */
  hit(key: string, options: RateLimitOptions): void {
    const now = Date.now();
    this.sweep(now, options.windowMs);

    const bucket = this.buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      this.buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return;
    }

    bucket.count += 1;
    if (bucket.count > options.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      throw new TRPCError({
        code: 'TOO_MANY_REQUESTS',
        message: `Demasiados intentos. Reintenta en ${retryAfter}s.`,
      });
    }
  }

  /** Limpia buckets vencidos de forma perezosa para acotar la memoria. */
  private sweep(now: number, windowMs: number): void {
    if (now - this.lastSweep < windowMs) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (now >= bucket.resetAt) this.buckets.delete(key);
    }
  }
}
