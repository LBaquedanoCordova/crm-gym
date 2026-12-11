import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { UsersRouter } from './users.router.js';
import { UsersService } from './users.service.js';

@Module({
  // AuthModule aporta PasswordService (hash de contraseñas). AuditService es global.
  imports: [AuthModule],
  providers: [UsersService, UsersRouter],
  exports: [UsersService, UsersRouter],
})
export class UsersModule {}
