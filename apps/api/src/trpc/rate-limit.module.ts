import { Global, Module } from '@nestjs/common';
import { RateLimitService } from './rate-limit.service.js';

/**
 * Expone `RateLimitService` como singleton global para que compartan el MISMO
 * store en memoria tanto los procedimientos tRPC (login/refresh/logout) como el
 * limitador baseline del middleware Express de `/trpc`. Un store por instancia
 * sería incorrecto (buckets distintos); por eso es global y único.
 */
@Global()
@Module({
  providers: [RateLimitService],
  exports: [RateLimitService],
})
export class RateLimitModule {}
