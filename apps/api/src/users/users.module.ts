import { Module } from '@nestjs/common';
import { UsersRouter } from './users.router.js';
import { UsersService } from './users.service.js';

@Module({
  providers: [UsersService, UsersRouter],
  exports: [UsersService, UsersRouter],
})
export class UsersModule {}
