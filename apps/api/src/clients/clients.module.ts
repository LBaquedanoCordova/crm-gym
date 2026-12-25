import { Module } from '@nestjs/common';
import { CommunicationModule } from '../communication/communication.module.js';
import { ClientsRouter } from './clients.router.js';
import { ClientsService } from './clients.service.js';

/** Clientes (Fase 1). Importa Communication para encolar la bienvenida (outbox). */
@Module({
  imports: [CommunicationModule],
  providers: [ClientsService, ClientsRouter],
  exports: [ClientsService, ClientsRouter],
})
export class ClientsModule {}
