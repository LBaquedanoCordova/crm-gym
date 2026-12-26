import { Injectable } from '@nestjs/common';
import { router } from './trpc.js';
import { AuditRouter } from '../audit/audit.router.js';
import { AuthRouter } from '../auth/auth.router.js';
import { ClientsRouter } from '../clients/clients.router.js';
import { MembershipsRouter } from '../memberships/memberships.router.js';
import { PlansRouter } from '../memberships/plans.router.js';
import { CashRouter } from '../payments/cash.router.js';
import { PaymentsRouter } from '../payments/payments.router.js';
import { AccessRouter } from '../access/access.router.js';
import { CommunicationRouter } from '../communication/communication.router.js';
import { ReportsRouter } from '../reports/reports.router.js';
import { UsersRouter } from '../users/users.router.js';
import { InventoryRouter } from '../inventory/inventory.router.js';
import { BillingRouter } from '../billing/billing.router.js';
import { PlatformRouter } from '../platform/platform.router.js';

@Injectable()
export class TrpcRouter {
  constructor(
    private readonly authRouter: AuthRouter,
    private readonly usersRouter: UsersRouter,
    private readonly clientsRouter: ClientsRouter,
    private readonly plansRouter: PlansRouter,
    private readonly membershipsRouter: MembershipsRouter,
    private readonly cashRouter: CashRouter,
    private readonly paymentsRouter: PaymentsRouter,
    private readonly accessRouter: AccessRouter,
    private readonly communicationRouter: CommunicationRouter,
    private readonly reportsRouter: ReportsRouter,
    private readonly auditRouter: AuditRouter,
    private readonly inventoryRouter: InventoryRouter,
    private readonly billingRouter: BillingRouter,
    private readonly platformRouter: PlatformRouter,
  ) {}

  createAppRouter() {
    return router({
      auth: this.authRouter.build(),
      users: this.usersRouter.build(),
      clients: this.clientsRouter.build(),
      plans: this.plansRouter.build(),
      memberships: this.membershipsRouter.build(),
      cash: this.cashRouter.build(),
      payments: this.paymentsRouter.build(),
      access: this.accessRouter.build(),
      communication: this.communicationRouter.build(),
      reports: this.reportsRouter.build(),
      audit: this.auditRouter.build(),
      inventory: this.inventoryRouter.build(),
      billing: this.billingRouter.build(),
      platform: this.platformRouter.build(),
    });
  }
}

/** Tipo del router raíz, consumido por el frontend para el tipado end-to-end. */
export type AppRouter = ReturnType<TrpcRouter['createAppRouter']>;
