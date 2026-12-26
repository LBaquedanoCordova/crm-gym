import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { MembershipJobs } from './memberships.jobs.js';
import { MembershipsRouter } from './memberships.router.js';
import { MembershipsService } from './memberships.service.js';
import { PlansRouter } from './plans.router.js';
import { PlansService } from './plans.service.js';

// JobsModule es @Global (una sola instancia de pg-boss), pero se importa aquí
// para que el módulo sea autónomo también en los tests que lo montan aislado.
@Module({
  imports: [JobsModule],
  providers: [PlansService, PlansRouter, MembershipsService, MembershipsRouter, MembershipJobs],
  exports: [PlansService, PlansRouter, MembershipsService, MembershipsRouter],
})
export class MembershipsModule {}
