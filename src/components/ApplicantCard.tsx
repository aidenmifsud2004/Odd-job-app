import { StyleSheet, View } from 'react-native';
import { euro } from '../domain/format';
import { APPLICATION_STATUS_LABEL } from '../domain/status';
import type { ApplicantListItem } from '../domain/types';
import { colors, radius, spacing } from '../theme/tokens';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { PressableCard } from './ui/Card';
import { RatingPill } from './ui/Rating';
import { Text } from './ui/Text';

export function ApplicantCard({ a, jobPriceCents, onPress }: { a: ApplicantListItem; jobPriceCents: number; onPress: () => void }) {
  const st = APPLICATION_STATUS_LABEL[a.status];
  const waitingOnMe = a.status === 'pending' && a.awaiting === 'customer';
  const diff = a.amountCents - jobPriceCents;
  return (
    <PressableCard onPress={onPress} accessibilityLabel={`Applicant ${a.worker.name}, offering ${euro(a.amountCents)}`} testID={`applicant-${a.worker.name}`}>
      <View style={styles.row}>
        <Avatar name={a.worker.name} url={a.worker.avatarUrl} size={50} />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Text variant="bodyStrong">{a.worker.name}</Text>
            {a.worker.isDemo ? <Badge label="Demo" tone="muted" small /> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center', flexWrap: 'wrap' }}>
            <RatingPill rating={a.worker.workerRating} />
            <Text variant="caption">{a.worker.workerRating.count ? `${a.worker.workerRating.count} review${a.worker.workerRating.count === 1 ? '' : 's'}` : 'No reviews yet'}</Text>
            <Text variant="caption">{`${a.worker.completedJobs} job${a.worker.completedJobs === 1 ? '' : 's'} done`}</Text>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text variant="price">{euro(a.amountCents)}</Text>
          {diff !== 0 ? <Text variant="caption" color={colors.primaryDark}>{`${diff > 0 ? '+' : '−'}${euro(Math.abs(diff))}`}</Text> : <Text variant="caption">As advertised</Text>}
        </View>
      </View>
      {a.isAlternativeOffer && a.message ? (
        <View style={styles.quote}>
          <Text variant="caption" color={colors.text}>{`“${a.message}”`}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' }}>
        {waitingOnMe ? <Badge label="Waiting for you" tone="primary" /> : <Badge label={a.status === 'countered' ? 'Waiting for applicant' : st.label} tone={a.status === 'countered' ? 'muted' : st.tone} />}
      </View>
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  quote: { marginTop: spacing.md, backgroundColor: colors.background, borderRadius: radius.md, padding: spacing.md },
});
