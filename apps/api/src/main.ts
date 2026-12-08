import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { Express } from 'express';
import { AppModule } from './app.module.js';
import { AppConfigService } from './config/app-config.service.js';
import { CookieService } from './auth/cookie.service.js';
import { TokenService } from './auth/token.service.js';
import { TrpcRouter } from './trpc/trpc.router.js';
import { createTrpcMiddleware } from './trpc/trpc.middleware.js';

async function bootstrap(): Promise<void> {
  // bodyParser: false → tRPC parsea su propio body; evita conflictos con el adapter.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const config = app.get(AppConfigService);

  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: config.get('WEB_ORIGIN'), credentials: true });

  // Monta la API tRPC sobre la instancia Express subyacente.
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  const trpcRouter = app.get(TrpcRouter);
  expressApp.use(
    '/trpc',
    createTrpcMiddleware({
      appRouter: trpcRouter.createAppRouter(),
      tokenService: app.get(TokenService),
      cookieService: app.get(CookieService),
    }),
  );

  const port = config.get('PORT');
  await app.listen(port);
  console.log(`API en http://localhost:${port}  ·  tRPC: /trpc  ·  health: /health/ready`);
}

void bootstrap();
