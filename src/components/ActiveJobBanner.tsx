import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { BookingSummary, JobSummary } from '../domain/types';
import { backend } from '../services/backend';
import { useApp } from '../state/AppProvider';
import { useLoad } from '../state/useLoad';
import { colors, radius, spacing } from '../theme/tokens';
import { Icon } from './ui/Icon';
import { Text } from './ui/Text';

type Item = { booking: BookingSummary; job: JobSummary };

/** Jobs that are running, or waiting for the viewer to confirm the start. */
export function activeItems(items: Item[], myId: string | undefined) {
  const running = items.filter((i) => i.booking.status === 'in_progress' || i.booking.status === 'completion_requested');
  const toConfirm = items.filter((i) => i.booking.status === 'confirmed' && i.booking.startRequestedBy && i.booking.startRequestedBy !== myId);
  return { running, toConfirm };
}

/**
 * A slim banner above the tab bar while a job is in progress (or the other
 * person is waiting for you to confirm the start). Tapping it reopens the job.
 */
export function ActiveJobBanner() {
  const { session } = useApp();
  const { data } = useLoad(
    async () => {
      if (!session) return [] as Item[];
      const [h, w] = await Promise.all([backend.listHiring(), backend.listWorking()]);
      return [...h, ...w].flatMap((x): Item[] => (x.booking ? [{ booking: x.booking, job: x.job }] : []));
    },
    [session?.userId],
    { interval: 15000 },
  );
  if (!data) return null;
  const { running, toConfirm } = activeItems(data, session?.userId);
  const item = running[0] ?? toConfirm[0];
  if (!item) return null;
  const isRunning = running.length > 0;
  const more = running.length + toConfirm.length - 1;
  const title = isRunning ? (item.booking.status === 'completion_requested' ? 'Completion requested' : 'Job in progress') : 'Ready to start?';
  const sub = `${item.job.title}${more > 0 ? ` · +${more} more` : ''}`;
  return (
    <Pressable
      testID="active-banner"
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${item.job.title}. Open`}
      onPress={() => router.push(isRunning ? `/active/${item.booking.id}` : `/booking/${item.booking.id}`)}
      style={({ pressed }) => [styles.banner, pressed && { backgroundColor: colors.primaryPressed }]}
    >
      <Icon name={isRunning ? 'play-circle-outline' : 'hand-left-outline'} size={22} color={colors.onPrimary} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" color={colors.onPrimary} numberOfLines={1}>{title}</Text>
        <Text variant="caption" color={colors.onPrimary} numberOfLines={1}>{sub}</Text>
      </View>
      <Icon name="chevron-forward" size={20} color={colors.onPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    marginHorizontal: spacing.md,
    marginBottom: 36,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
  },
});
