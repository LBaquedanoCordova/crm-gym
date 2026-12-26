import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { SecretCipherService } from '../common/crypto/secret-cipher.service.js';
import { CommunicationJobs } from './communication.jobs.js';
import { CommunicationRouter } from './communication.router.js';
import { CommunicationService } from './communication.service.js';
import { LogWhatsAppProvider, MetaWhatsAppProvider } from './whatsapp.provider.js';

/**
 * Comunicación (Fase 3): mensajería automática por WhatsApp (outbox + jobs) y
 * seguimiento manual por `wa.me`. Depende de Access (reutiliza las listas de
 * seguimiento) y de la infraestructura de jobs (global). Clients/Payments importan
 * este módulo para encolar bienvenida y confirmación de pago (sin ciclo: este
 * módulo no depende de ellos).
 */
@Module({
  imports: [AccessModule, JobsModule],
  providers: [
    CommunicationService,
    CommunicationRouter,
    CommunicationJobs,
    MetaWhatsAppProvider,
    LogWhatsAppProvider,
    SecretCipherService,
  ],
  exports: [CommunicationService, CommunicationRouter],
})
export class CommunicationModule {}
