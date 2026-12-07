import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, EmptyState, ErrorState, Header, Icon, Loading, Text } from '../components/ui';
import { timeAgo } from '../domain/format';
import type { AppNotification, NotificationType } from '../domain/types';
import { backend } from '../services/backend';
import { useApp } from '../state/AppProvider';
import { loadPrefs, mutedTypes } from '../state/notificationPrefs';
import { useLoad } from '../state/useLoad';
import { colors, spacing, fs } from '../theme/tokens';

const ICONS: Partial<Record<NotificationType, string>> = {
  application_new: 'person-add-outline',
  offer_new: 'pricetag-outline',
  counteroffer: 'swap-horizontal-outline',
  offer_accepted: 'thumbs-up-outline',
  application_declined: 'close-circle-outline',
  application_unsuccessful: 'close-circle-outline',
  booking_confirmed: 'calendar-outline',
  payment_confirmed: 'card-outline',
  message_new: 'chatbubble-outline',
  completion_requested: 'flag-outline',
  completion_reminder: 'timer-outline',
  payment_released: 'wallet-outline',
  review_reminder: 'star-outline',
  review_published: 'star',
  cancellation: 'remove-circle-outline',
  dispute: 'alert-circle-outline',
  job_updated: 'create-outline',
};

export default function Notifications() {
  const { refreshUnread } = useApp();
  const { data, loading, error, refreshing, refresh, reload } = useLoad(async () => {
    const [list, prefs] = await Promise.all([backend.listNotifications(), loadPrefs()]);
    const muted = mutedTypes(prefs);
    return list.filter((n) => !muted.has(n.type));
  }, [], { interval: 5000 });

  const open = async (n: AppNotification) => {
    if (!n.readAt) backend.markNotificationRead(n.id).then(refreshUnread).catch(() => {});
    if (n.link) router.push(n.link as never);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <Header
        title="Notifications"
        right={data?.some((n) => !n.readAt) ? <Button title="Read all" variant="ghost" size="sm" onPress={async () => { await backend.markAllNotificationsRead(); refreshUnread(); reload(); }} /> : null}
      />
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(n) => n.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
          ListEmptyComponent={<EmptyState icon="notifications-outline" title="You’re all caught up" body="Applications, offers, bookings and messages will show up here." />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 68 }} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => open(item)} style={({ pressed }) => [styles.row, !item.readAt && { backgroundColor: colors.surfacePressed }, pressed && { backgroundColor: colors.backgroundDeep }]} accessibilityRole="button">
              <View style={styles.icon}>
                <Icon name={ICONS[item.type] ?? 'notifications-outline'} size={19} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text variant={item.readAt ? 'body' : 'bodyStrong'}>{item.title}</Text>
                <Text variant="caption" numberOfLines={2}>{item.body}</Text>
                <Text variant="caption" style={{ fontSize: fs(12) }}>{timeAgo(item.createdAt)}</Text>
              </View>
              {!item.readAt ? <View style={styles.dot} /> : null}
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, alignItems: 'center' },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
});
