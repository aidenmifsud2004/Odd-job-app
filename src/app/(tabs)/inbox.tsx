import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Badge, EmptyState, ErrorState, Loading, Notice, Text } from '../../components/ui';
import { relativeShort } from '../../domain/format';
import { backend } from '../../services/backend';
import { useLoad } from '../../state/useLoad';
import { colors, spacing, fs } from '../../theme/tokens';

export default function Inbox() {
  const { data, loading, error, refreshing, refresh, reload } = useLoad(() => backend.listConversations(), [], { interval: 5000 });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={styles.head}>
        <Text variant="title">Inbox</Text>
      </View>
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(c) => c.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
          contentContainerStyle={{ paddingBottom: spacing.xxxl * 2 }}
          ListEmptyComponent={
            <View style={{ paddingHorizontal: spacing.lg }}>
              <EmptyState icon="chatbubbles-outline" title="No conversations yet" body="Messaging opens once a booking is confirmed and the payment is secured. Before that, offers are handled within each application." />
            </View>
          }
          ListFooterComponent={data?.length ? <Notice style={{ margin: spacing.lg }} icon="lock-closed-outline">Each conversation is private and linked to one booking.</Notice> : undefined}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/chat/${item.id}`)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.backgroundDeep }]} accessibilityRole="button" accessibilityLabel={`Conversation with ${item.other.name} about ${item.jobTitle}${item.unreadCount ? `, ${item.unreadCount} unread` : ''}`} testID={`conversation-${item.other.name}`}>
              <Avatar name={item.other.name} url={item.other.avatarUrl} size={50} />
              <View style={{ flex: 1, gap: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>{item.other.name}</Text>
                  {item.other.isDemo ? <Badge label="Demo" tone="muted" small /> : null}
                  <View style={{ flex: 1 }} />
                  {item.lastMessageAt ? <Text variant="caption" style={{ fontSize: fs(13) }}>{relativeShort(item.lastMessageAt)}</Text> : null}
                </View>
                <Text variant="caption" color={colors.primaryDark} numberOfLines={1}>{item.jobTitle}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: item.unreadCount ? colors.text : colors.textSecondary, fontWeight: item.unreadCount ? '600' : '400' }}>
                    {item.lastMessage ?? 'No messages yet'}
                  </Text>
                  {item.unreadCount ? (
                    <View style={styles.unread}><Text style={styles.unreadText}>{item.unreadCount}</Text></View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 82 }} />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  unread: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  unreadText: { color: colors.onPrimary, fontSize: fs(12), fontWeight: '700' },
});
