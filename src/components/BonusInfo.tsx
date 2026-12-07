import { View } from 'react-native';
import { BONUS_STATUS_TEXT, bonusWindowText } from '../domain/bonus';
import { countdown, euro, time24 } from '../domain/format';
import type { BookingSummary } from '../domain/types';
import { colors, spacing } from '../theme/tokens';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Icon } from './ui/Icon';
import { KeyValue } from './ui/Misc';
import { Text } from './ui/Text';

/**
 * Explains an ASAP completion bonus before anyone commits: the guaranteed
 * payment and the conditional bonus are always shown as separate amounts.
 */
export function BonusInfo({ priceCents, bonusCents, windowMinutes, viewer, style }: { priceCents: number; bonusCents: number; windowMinutes: number; viewer: 'worker' | 'customer'; style?: object }) {
  return (
    <Card style={{ gap: spacing.sm, borderWidth: 1, borderColor: colors.primary, ...style }} testID="bonus-info">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name="flash-outline" size={20} color={colors.primaryDark} />
        <Text variant="subheading" style={{ flex: 1 }}>{`+${euro(bonusCents)} ASAP completion bonus`}</Text>
      </View>
      <Text variant="body" color={colors.text}>{`Paid only if the work is completed within ${bonusWindowText(windowMinutes)} of the booking being confirmed.`}</Text>
      <View>
        <KeyValue label={viewer === 'worker' ? 'Guaranteed payment' : 'Job payment (guaranteed)'} value={euro(priceCents)} strong />
        <KeyValue label="Conditional bonus" value={`+${euro(bonusCents)}`} />
        <KeyValue label={viewer === 'worker' ? 'Most you can earn' : 'Most you pay the worker'} value={euro(priceCents + bonusCents)} muted />
      </View>
      <Text variant="caption">
        {viewer === 'worker'
          ? 'What counts is when you tap “Request completion” — a slow confirmation by the customer never costs you the bonus. If you miss the time limit, you still get the full job payment, and you can dispute a withheld bonus within 48 hours. Simulated during the beta.'
          : 'The bonus is secured at booking. If the worker asks for completion in time, it’s paid with the job payment; if not, it’s refunded to you after 48 hours unless the worker disputes it. Simulated during the beta.'}
      </Text>
    </Card>
  );
}

/** Bonus progress on a booking: time left, outcome, refund hold and dispute. */
export function BonusStatusLine({ b, isCustomer, now, onDispute }: { b: BookingSummary; isCustomer: boolean; now: Date; onDispute?: () => void }) {
  if (!b.bonusCents || b.bonusStatus === 'none') return null;
  const st = BONUS_STATUS_TEXT[b.bonusStatus];
  const left = b.bonusDeadline ? Date.parse(b.bonusDeadline) - now.getTime() : 0;
  let detail = '';
  switch (b.bonusStatus) {
    case 'pending':
      detail =
        left > 0
          ? `${countdown(b.bonusDeadline!, now)} left — ${isCustomer ? 'paid if the worker asks for completion' : 'tap “Request completion”'} by ${time24(b.bonusDeadline!)}.`
          : 'The time limit has passed.';
      break;
    case 'earned':
      detail = 'Completion was requested in time. The bonus is paid together with the job payment.';
      break;
    case 'missed':
      detail = b.bonusRefundAt
        ? `Refunded to the customer in ${countdown(b.bonusRefundAt, now)}${isCustomer ? ' unless the worker disputes it' : ' unless you dispute it'}. The standard payment isn’t affected.`
        : 'Completion wasn’t requested within the time limit. The standard payment isn’t affected.';
      break;
    case 'disputed':
      detail = `${isCustomer ? 'The worker' : 'You'} disputed the withheld bonus. It stays secured while Odd Job reviews it.`;
      break;
    case 'released':
      detail = `${euro(b.bonusCents)} paid to the worker (simulated).`;
      break;
    case 'refunded':
      detail = `${euro(b.bonusCents + b.bonusFeeCents)} refunded to the customer — the bonus and its share of the fee (simulated).`;
      break;
  }
  return (
    <View style={{ gap: spacing.xs }} testID="bonus-status">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Badge label={`${st.label} · ${euro(b.bonusCents)}`} tone={st.tone} icon="flash-outline" small />
      </View>
      <Text variant="caption" color={colors.text}>{detail}</Text>
      {b.bonusNote ? <Text variant="caption">{`Odd Job’s decision: ${b.bonusNote}`}</Text> : null}
      {!isCustomer && b.bonusStatus === 'missed' && b.bonusRefundAt && onDispute ? (
        <Button title="Dispute the withheld bonus" icon="flag-outline" variant="outline" size="sm" onPress={onDispute} testID="dispute-bonus" />
      ) : null}
    </View>
  );
}
