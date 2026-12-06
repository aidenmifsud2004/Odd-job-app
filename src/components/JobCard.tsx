import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { categoryName } from '../domain/categories';
import { duration, euro } from '../domain/format';
import { jobCoverUri } from '../domain/jobImages';
import type { Category, JobSummary } from '../domain/types';
import { colors, radius, spacing } from '../theme/tokens';
import { Icon } from './ui/Icon';
import { PressableCard } from './ui/Card';
import { SmartImage } from './ui/SmartImage';
import { Text } from './ui/Text';

/**
 * Compact marketplace card: small rounded photo, title, category, payment, fixed/negotiable, duration.
 * Plus a discreet ASAP marker on urgent jobs (and a "Demo" marker on demo listings).
 */
export const JobCard = memo(function JobCard({ job, categories, onPress, footer }: { job: JobSummary; categories: Category[]; onPress: () => void; footer?: React.ReactNode }) {
  return (
    <PressableCard onPress={onPress} style={styles.card} accessibilityLabel={`${job.title}, ${euro(job.priceCents)} ${job.pricing}, ${duration(job.durationMinutes)}`} testID={`job-card-${job.title}`}>
      <View style={styles.row}>
        <SmartImage uri={jobCoverUri(job)} style={styles.thumb} />
        <View style={styles.main}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {job.title}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {categoryName(categories, job.categoryId)}
          </Text>
          <View style={styles.meta}>
            <Icon name="time-outline" size={13} color={colors.textSecondary} />
            <Text variant="caption">{duration(job.durationMinutes)}</Text>
            {job.scheduleType === 'asap' ? (
              <View style={styles.asap}>
                <Text style={styles.asapText}>ASAP</Text>
              </View>
            ) : null}
            {job.isDemo ? <Text style={styles.demo}>Demo</Text> : null}
          </View>
        </View>
        <View style={styles.priceCol}>
          <Text variant="price">{euro(job.priceCents, { compact: true })}</Text>
          <Text style={[styles.pricing, job.pricing === 'negotiable' && { color: colors.primaryDark }]}>{job.pricing === 'fixed' ? 'Fixed price' : 'Negotiable'}</Text>
        </View>
      </View>
      {footer}
    </PressableCard>
  );
});

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.md, paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 56, height: 56, borderRadius: radius.md },
  main: { flex: 1, gap: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  asap: { marginLeft: 6, backgroundColor: colors.warningSoft, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  asapText: { fontSize: 10, fontWeight: '800', color: colors.warning, letterSpacing: 0.5 },
  demo: { marginLeft: 6, fontSize: 11, color: colors.textMuted, fontWeight: '600' },
  priceCol: { alignItems: 'flex-end', gap: 2 },
  pricing: { fontSize: 12, color: colors.textSecondary, fontWeight: '500' },
});
