import { Injectable } from '@nestjs/common';
import { router } from './trpc.js';
import { AuthRouter } from '../auth/auth.router.js';
import { UsersRouter } from '../users/users.router.js';

@Injectable()
export class TrpcRouter {
  constructor(
    private readonly authRouter: AuthRouter,
    private readonly usersRouter: UsersRouter,
  ) {}

  createAppRouter() {
    return router({
      auth: this.authRouter.build(),
      users: this.usersRouter.build(),
    });
  }
}

/** Tipo del router raíz, consumido por el frontend para el tipado end-to-end. */
export type AppRouter = ReturnType<TrpcRouter['createAppRouter']>;
