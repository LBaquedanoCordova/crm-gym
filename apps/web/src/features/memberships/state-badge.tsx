import {
  MEMBERSHIP_DERIVED_STATE_LABELS,
  type MembershipDerivedState,
} from '@crm-gym/shared';
import { Badge, type BadgeProps } from '@/components/ui/badge';

const STATE_VARIANT: Record<MembershipDerivedState, BadgeProps['variant']> = {
  NONE: 'muted',
  ACTIVE: 'success',
  UPCOMING: 'warning',
  GRACE: 'warning',
  EXPIRED: 'danger',
  FROZEN: 'info',
  CANCELLED: 'muted',
};

/** Badge con el estado derivado de la membresía (activa / por vencer / vencida / …). */
export function StateBadge({ state }: { state: MembershipDerivedState }) {
  return <Badge variant={STATE_VARIANT[state]}>{MEMBERSHIP_DERIVED_STATE_LABELS[state]}</Badge>;
}
