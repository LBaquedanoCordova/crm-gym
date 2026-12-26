import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { InventoryRouter } from './inventory.router.js';
import { ProductsService } from './products.service.js';
import { SalesService } from './sales.service.js';

/**
 * Inventario (Fase 4, módulo opcional). Catálogo de productos y venta en caja. Importa
 * Platform (guard de módulo), Payments (reutiliza la caja: `CashService`) y Billing
 * (encola la boleta en la venta). Sin ciclo: ni Payments ni Billing dependen de este.
 */
@Module({
  imports: [PlatformModule, PaymentsModule, BillingModule],
  providers: [ProductsService, SalesService, InventoryRouter],
  exports: [InventoryRouter],
})
export class InventoryModule {}
