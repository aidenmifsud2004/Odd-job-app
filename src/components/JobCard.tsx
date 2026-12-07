import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { categoryName } from '../domain/categories';
import { euro } from '../domain/format';
import { jobDurationText } from '../domain/duration';
import { jobCoverUri } from '../domain/jobImages';
import type { Category, JobSummary } from '../domain/types';
import { appearance, colors, fs, radius, spacing } from '../theme/tokens';
import { Icon } from './ui/Icon';
import { PressableCard } from './ui/Card';
import { SmartImage } from './ui/SmartImage';
import { Text } from './ui/Text';

/** With large text the price moves under the title so titles aren't squeezed. */
const STACKED = appearance.scale > 1.05;

/**
 * Compact marketplace card: photo, title (up to two lines), where it happens
 * (locality or Remote), duration, and the payment in large type.
 * Badges always pair colour with text/icon.
 */
export const JobCard = memo(function JobCard({ job, categories, onPress, footer, distanceKm }: { job: JobSummary; categories: Category[]; onPress: () => void; footer?: React.ReactNode; distanceKm?: number | null }) {
  const where = job.mode === 'remote' ? 'Remote' : job.locality ?? 'In person';
  const label = [
    job.title,
    `${euro(job.priceCents)} ${job.pricing === 'fixed' ? 'fixed price' : 'negotiable'}`,
    job.mode === 'remote' ? 'remote job' : `in person in ${where}`,
    jobDurationText(job),
    job.endAt ? 'multi-day job, one total payment' : null,
    categoryName(categories, job.categoryId),
    job.scheduleType === 'asap' ? 'needed as soon as possible' : null,
    job.bonusCents ? `plus ${euro(job.bonusCents)} bonus if completed quickly` : null,
    job.isDemo ? 'demo listing' : null,
  ]
    .filter(Boolean)
    .join(', ');
  const price = (
    <View style={STACKED ? styles.priceRow : styles.priceCol}>
      <Text style={styles.price}>{euro(job.priceCents, { compact: true })}</Text>
      <Text style={[styles.pricing, job.pricing === 'negotiable' && { color: colors.primaryDark }]}>{job.endAt ? (job.pricing === 'fixed' ? 'Total · fixed' : 'Total · negotiable') : job.pricing === 'fixed' ? 'Fixed' : 'Negotiable'}</Text>
      {job.bonusCents ? <Text style={[styles.pricing, { color: colors.primaryDark }]} testID="card-bonus">{`+${euro(job.bonusCents, { compact: true })} bonus`}</Text> : null}
    </View>
  );
  return (
    <PressableCard onPress={onPress} style={styles.card} accessibilityLabel={label} testID={`job-card-${job.title}`}>
      <View style={styles.row}>
        <SmartImage uri={jobCoverUri(job)} style={styles.thumb} />
        <View style={styles.main}>
          <Text style={styles.title} numberOfLines={STACKED ? 4 : 2}>
            {job.title}
          </Text>
          <View style={styles.meta}>
            <Icon name={job.mode === 'remote' ? 'laptop-outline' : 'location-outline'} size={fs(15)} color={colors.textSecondary} />
            <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
              {distanceKm != null && job.mode === 'in_person' ? `${where} · ${distanceKm < 1 ? '<1' : Math.round(distanceKm)} km` : where}
            </Text>
          </View>
          <View style={styles.meta}>
            <Icon name={job.endAt ? 'calendar-number-outline' : 'time-outline'} size={fs(15)} color={colors.textSecondary} />
            <Text variant="caption">{jobDurationText(job)}</Text>
            {job.scheduleType === 'asap' ? (
              <View style={styles.asap}>
                <Icon name="flash-outline" size={fs(12)} color={colors.warning} />
                <Text style={styles.asapText}>ASAP</Text>
              </View>
            ) : null}
            {job.isDemo ? <Text style={styles.demo}>Demo</Text> : null}
          </View>
          {STACKED ? price : null}
        </View>
        {STACKED ? null : price}
      </View>
      {footer}
    </PressableCard>
  );
});

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.md, paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: STACKED ? 'flex-start' : 'center', gap: spacing.md },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  main: { flex: 1, gap: 3, minWidth: 0 },
  title: { fontSize: fs(17), lineHeight: fs(22), fontWeight: '700', color: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  asap: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 6, backgroundColor: colors.warningSoft, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  asapText: { fontSize: fs(12), fontWeight: '800', color: colors.warning, letterSpacing: 0.4 },
  demo: { marginLeft: 6, fontSize: fs(13), color: colors.textMuted, fontWeight: '600' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: 2 },
  priceCol: { alignItems: 'flex-end', gap: 2, alignSelf: 'flex-start', paddingTop: 2 },
  price: { fontSize: fs(20), fontWeight: '800', color: colors.primaryDark, letterSpacing: -0.3 },
  pricing: { fontSize: fs(13), color: colors.textSecondary, fontWeight: '600' },
});
