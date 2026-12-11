import { Injectable } from '@nestjs/common';
import { createPlanSchema, planIdSchema, updatePlanSchema } from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { PlansService } from './plans.service.js';
import { toPublicPlan } from './membership.view.js';

@Injectable()
export class PlansRouter {
  constructor(private readonly plans: PlansService) {}

  build() {
    return router({
      list: actionProcedure('plan:read').query(async ({ ctx }) => {
        const plans = await this.plans.list(ctx.user.tenantId);
        return plans.map(toPublicPlan);
      }),

      create: actionProcedure('plan:create')
        .input(createPlanSchema)
        .mutation(async ({ ctx, input }) => {
          const plan = await this.plans.create(ctx.user.tenantId, ctx.user.id, input);
          return toPublicPlan(plan);
        }),

      update: actionProcedure('plan:update')
        .input(updatePlanSchema)
        .mutation(async ({ ctx, input }) => {
          const plan = await this.plans.update(ctx.user.tenantId, ctx.user.id, input);
          return toPublicPlan(plan);
        }),

      remove: actionProcedure('plan:delete')
        .input(planIdSchema)
        .mutation(async ({ ctx, input }) => {
          await this.plans.remove(ctx.user.tenantId, ctx.user.id, input.id);
          return { success: true };
        }),
    });
  }
}
