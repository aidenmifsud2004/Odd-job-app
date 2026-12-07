import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Badge, Button, EmptyState, ErrorState, Loading, Notice, SearchField, SegmentedControl, Text, useFeedback } from '../../components/ui';
import { relativeShort } from '../../domain/format';
import type { Conversation } from '../../domain/types';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useLoad } from '../../state/useLoad';
import { colors, fs, spacing } from '../../theme/tokens';

type Tab = 'active' | 'archived';

/** Matches the job title, the other person's name or the latest message. */
function matches(c: Conversation, q: string) {
  if (!q) return true;
  const hay = `${c.jobTitle} ${c.other.name} ${c.other.businessName ?? ''} ${c.lastMessage ?? ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export default function Inbox() {
  const fb = useFeedback();
  const { data, loading, error, refreshing, refresh, reload } = useLoad(() => backend.listConversations(), [], { interval: 5000 });
  const [tab, setTab] = useState<Tab>('active');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const all = useMemo(() => data ?? [], [data]);
  const archivedCount = all.filter((c) => c.archived).length;
  const list = useMemo(() => all.filter((c) => (tab === 'archived' ? c.archived : !c.archived) && matches(c, query.trim())), [all, tab, query]);

  const restore = async (c: Conversation) => {
    if (busy) return;
    setBusy(c.id);
    try {
      await backend.restoreConversation(c.id);
      fb.toast('Moved back to Active', { icon: 'arrow-undo-outline' });
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={styles.head}>
        <Text variant="title">Inbox</Text>
        <SegmentedControl
          options={[
            { value: 'active', label: 'Active' },
            { value: 'archived', label: archivedCount ? `Archived (${archivedCount})` : 'Archived' },
          ]}
          value={tab}
          onChange={setTab}
          testID="inbox-tab"
        />
        {all.length > 0 ? <SearchField value={query} onChange={setQuery} placeholder={tab === 'archived' ? 'Search archived chats' : 'Search chats'} testID="inbox-search" /> : null}
      </View>
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
          contentContainerStyle={{ paddingBottom: spacing.xxxl * 2 }}
          ListEmptyComponent={
            <View style={{ paddingHorizontal: spacing.lg }}>
              {query.trim() ? (
                <EmptyState icon="search-outline" title="No matching chats" body={tab === 'active' && archivedCount ? 'Try a different word, or look in Archived.' : 'Try a different word.'} />
              ) : tab === 'archived' ? (
                <EmptyState icon="archive-outline" title="No archived chats" body="Chats for completed jobs move here automatically after 7 days. You can also archive a finished chat yourself. Nothing is ever deleted." />
              ) : (
                <EmptyState icon="chatbubbles-outline" title={all.length ? 'No active chats' : 'No conversations yet'} body={all.length ? 'Your finished chats are in Archived.' : 'Messaging opens once a booking is confirmed and the payment is secured. Before that, offers are handled within each application.'} />
              )}
            </View>
          }
          ListFooterComponent={
            list.length ? (
              <Notice style={{ margin: spacing.lg }} icon={tab === 'archived' ? 'archive-outline' : 'lock-closed-outline'}>
                {tab === 'archived'
                  ? 'Archived chats are only hidden from your Active list. Messages are never deleted, and archiving only affects you.'
                  : 'Each conversation is private and linked to one booking. Chats with an open dispute always stay here.'}
              </Notice>
            ) : undefined
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/chat/${item.id}`)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.backgroundDeep }]} accessibilityRole="button" accessibilityLabel={`Conversation with ${item.other.name} about ${item.jobTitle}${item.unreadCount ? `, ${item.unreadCount} unread` : ''}${item.hasOpenIssue ? ', dispute open' : ''}`} testID={`conversation-${item.other.name}`}>
              <Avatar name={item.other.name} url={item.other.avatarUrl} size={50} />
              <View style={{ flex: 1, gap: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>{item.other.name}</Text>
                  {item.other.isDemo ? <Badge label="Demo" tone="muted" small /> : null}
                  {item.hasOpenIssue ? <Badge label="Dispute open" tone="danger" small /> : null}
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
                {tab === 'archived' ? (
                  <View style={{ flexDirection: 'row', marginTop: spacing.xs }}>
                    <Button title="Restore" icon="arrow-undo-outline" variant="secondary" size="sm" loading={busy === item.id} onPress={() => restore(item)} testID={`restore-${item.other.name}`} />
                  </View>
                ) : null}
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
  head: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  unread: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  unreadText: { color: colors.onPrimary, fontSize: fs(12), fontWeight: '700' },
});
