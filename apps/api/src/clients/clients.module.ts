import { Module } from '@nestjs/common';
import { ClientsRouter } from './clients.router.js';
import { ClientsService } from './clients.service.js';

@Module({
  providers: [ClientsService, ClientsRouter],
  exports: [ClientsService, ClientsRouter],
})
export class ClientsModule {}
