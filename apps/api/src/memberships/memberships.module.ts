import { Module } from '@nestjs/common';
import { MembershipsRouter } from './memberships.router.js';
import { MembershipsService } from './memberships.service.js';
import { PlansRouter } from './plans.router.js';
import { PlansService } from './plans.service.js';

@Module({
  providers: [PlansService, PlansRouter, MembershipsService, MembershipsRouter],
  exports: [PlansService, PlansRouter, MembershipsService, MembershipsRouter],
})
export class MembershipsModule {}
