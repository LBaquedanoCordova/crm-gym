import { Injectable } from '@nestjs/common';
import {
  assignMembershipSchema,
  can,
  freezeMembershipSchema,
  membershipIdSchema,
  renewMembershipSchema,
} from '@crm-gym/shared';
import { actionProcedure, router } from '../trpc/trpc.js';
import { limaToday } from '../common/utils/time.js';
import type { Membership } from '../prisma/client.js';
import { MembershipsService } from './memberships.service.js';
import { toMembershipListItem } from './membership.view.js';

function summarize(membership: Membership) {
  return { id: membership.id, status: membership.status, endDate: membership.endDate };
}

@Injectable()
export class MembershipsRouter {
  constructor(private readonly memberships: MembershipsService) {}

  build() {
    return router({
      // Lista operativa de membresías vigentes con su estado derivado
      // (sirve para ver activas / por vencer / vencidas).
      list: actionProcedure('membership:read').query(async ({ ctx }) => {
        const now = limaToday();
        const items = await this.memberships.listActive(ctx.user.tenantId);
        return items.map((m) => toMembershipListItem(m, now));
      }),

      assign: actionProcedure('membership:assign')
        .input(assignMembershipSchema)
        .mutation(async ({ ctx, input }) => {
          const membership = await this.memberships.assign(
            ctx.user.tenantId,
            ctx.user.id,
            input,
            can(ctx.user.role, 'membership:discount'),
          );
          return summarize(membership);
        }),

      renew: actionProcedure('membership:renew')
        .input(renewMembershipSchema)
        .mutation(async ({ ctx, input }) => {
          const membership = await this.memberships.renew(
            ctx.user.tenantId,
            ctx.user.id,
            input,
            can(ctx.user.role, 'membership:discount'),
          );
          return summarize(membership);
        }),

      freeze: actionProcedure('membership:freeze')
        .input(freezeMembershipSchema)
        .mutation(async ({ ctx, input }) => {
          const membership = await this.memberships.freeze(ctx.user.tenantId, ctx.user.id, input);
          return summarize(membership);
        }),

      resume: actionProcedure('membership:freeze')
        .input(membershipIdSchema)
        .mutation(async ({ ctx, input }) => {
          const membership = await this.memberships.resume(
            ctx.user.tenantId,
            ctx.user.id,
            input.membershipId,
          );
          return summarize(membership);
        }),

      cancel: actionProcedure('membership:cancel')
        .input(membershipIdSchema)
        .mutation(async ({ ctx, input }) => {
          const membership = await this.memberships.cancel(
            ctx.user.tenantId,
            ctx.user.id,
            input.membershipId,
          );
          return summarize(membership);
        }),
    });
  }
}
