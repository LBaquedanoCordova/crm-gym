import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ClientsModule } from '../clients/clients.module.js';
import { MembershipsModule } from '../memberships/memberships.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AccessModule } from '../access/access.module.js';
import { CommunicationModule } from '../communication/communication.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { UsersModule } from '../users/users.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { TrpcRouter } from './trpc.router.js';

@Module({
  // AuditModule es @Global (aporta AuditRouter), por eso no se importa aquí.
  imports: [
    AuthModule,
    UsersModule,
    ClientsModule,
    MembershipsModule,
    PaymentsModule,
    AccessModule,
    CommunicationModule,
    ReportsModule,
    InventoryModule,
    BillingModule,
    PlatformModule,
  ],
  providers: [TrpcRouter],
  exports: [TrpcRouter],
})
export class TrpcModule {}
