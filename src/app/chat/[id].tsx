import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, ErrorState, Header, Icon, IconButton, Loading, SmartImage, Text, useFeedback } from '../../components/ui';
import { dateLong, time24 } from '../../domain/format';
import type { AttachmentInput, Message } from '../../domain/types';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { pickFile, pickImage } from '../../services/media';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, radius, spacing, fs } from '../../theme/tokens';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, refreshUnread } = useApp();
  const fb = useFeedback();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<AttachmentInput | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const { data, loading, error, reload } = useLoad(() => backend.getConversation(id), [id], { interval: 3000 });
  const lastCount = useRef(0);

  useEffect(() => {
    if (!data) return;
    const unread = data.messages.some((m) => m.senderId && m.senderId !== session?.userId && !m.readAt);
    if (unread) backend.markConversationRead(id).then(refreshUnread).catch(() => {});
    if (data.messages.length !== lastCount.current) {
      lastCount.current = data.messages.length;
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
    }
  }, [data, id, session?.userId, refreshUnread]);

  const send = async () => {
    if ((!text.trim() && !pending) || sending) return;
    setSending(true);
    try {
      await backend.sendMessage(id, { body: text.trim() || null, attachment: pending });
      setText('');
      setPending(null);
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  const attach = async (kind: 'image' | 'file') => {
    try {
      const a = kind === 'image' ? await pickImage() : await pickFile();
      if (a) setPending(a);
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  const archive = async () => {
    const ok = await fb.confirm({ title: 'Archive this chat?', message: 'It moves to Archived in your Inbox. Nothing is deleted, and the other person’s Inbox is not affected. You can restore it at any time.', confirmLabel: 'Archive' });
    if (!ok) return;
    try {
      await backend.archiveConversation(id);
      fb.toast('Chat archived', { icon: 'archive-outline' });
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  const restore = async () => {
    try {
      await backend.restoreConversation(id);
      fb.toast('Moved back to Active', { icon: 'arrow-undo-outline' });
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  if (loading && !data) return <SafeAreaView style={styles.root}><Header title="Messages" /><Loading /></SafeAreaView>;
  if (error || !data) return <SafeAreaView style={styles.root}><Header title="Messages" /><ErrorState message={error ?? 'Not found'} onRetry={reload} /></SafeAreaView>;
  const c = data.conversation;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header
        title={c.other.name}
        subtitle={c.jobTitle}
        right={
          <View style={{ flexDirection: 'row' }}>
            {c.canArchive && !c.archived ? <IconButton icon="archive-outline" label="Archive chat" onPress={archive} /> : null}
            {['confirmed', 'in_progress', 'completion_requested', 'disputed'].includes(c.bookingStatus) ? (
              <IconButton icon="shield-outline" label="Safety" onPress={() => router.push(`/safety/${c.bookingId}`)} testID="chat-safety" />
            ) : null}
            <IconButton icon="document-text-outline" label="View booking" onPress={() => router.push(`/booking/${c.bookingId}`)} />
          </View>
        }
      />
      {c.archived ? (
        <View style={styles.archived}>
          <Icon name="archive-outline" size={16} color={colors.textSecondary} />
          <Text variant="caption" style={{ flex: 1 }}>Archived for you. Messages are kept.</Text>
          <Pressable onPress={restore} accessibilityRole="button" testID="chat-restore" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text variant="bodyStrong" color={colors.primaryDark}>Restore</Text>
          </Pressable>
        </View>
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={listRef}
          data={data.messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          renderItem={({ item, index }) => {
            const prev = data.messages[index - 1];
            const showDate = !prev || new Date(prev.createdAt).toDateString() !== new Date(item.createdAt).toDateString();
            return (
              <View>
                {showDate ? <Text variant="caption" align="center" style={{ marginVertical: spacing.sm }}>{dateLong(item.createdAt)}</Text> : null}
                <Bubble m={item} mine={item.senderId === session?.userId} otherName={c.other.name} />
              </View>
            );
          }}
        />
        {c.locked ? (
          <View style={styles.locked}><Icon name="lock-closed-outline" size={16} color={colors.textSecondary} /><Text variant="caption">This booking was cancelled, so messaging is closed.</Text></View>
        ) : (
          <View style={styles.composer}>
            {pending ? (
              <View style={styles.pending}>
                <Icon name={pending.kind === 'image' ? 'image-outline' : 'document-attach-outline'} size={16} color={colors.primary} />
                <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>{pending.name}</Text>
                <IconButton icon="close" label="Remove attachment" size={16} onPress={() => setPending(null)} style={{ width: 28, height: 28 }} />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs }}>
              <IconButton icon="image-outline" label="Send a photo" color={colors.primary} onPress={() => attach('image')} />
              <IconButton icon="attach-outline" label="Attach a file" color={colors.primary} onPress={() => attach('file')} />
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Message"
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={2000}
                style={styles.input}
                accessibilityLabel="Message"
                testID="chat-input"
                onKeyPress={(e) => {
                  const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                  if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                    (e as unknown as { preventDefault: () => void }).preventDefault?.();
                    send();
                  }
                }}
              />
              <Pressable onPress={send} disabled={sending || (!text.trim() && !pending)} style={[styles.send, (sending || (!text.trim() && !pending)) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel="Send" testID="chat-send">
                <Icon name="arrow-up" size={20} color={colors.onPrimary} />
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ m, mine, otherName }: { m: Message; mine: boolean; otherName: string }) {
  if (m.kind === 'system') {
    return (
      <View style={styles.system}>
        <Icon name="information-circle-outline" size={15} color={colors.primaryDark} />
        <Text variant="caption" color={colors.text} style={{ flex: 1 }}>{m.body}</Text>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', gap: spacing.sm, alignItems: 'flex-end' }}>
      {!mine ? <Avatar name={otherName} size={26} /> : null}
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        {m.kind === 'deliverable' ? <Text variant="caption" color={mine ? colors.bubbleMeta : colors.primaryDark} style={{ fontWeight: '700' }}>Completion request</Text> : null}
        {m.attachmentUrl && m.attachmentType === 'image' ? <SmartImage uri={m.attachmentUrl} style={{ width: 200, height: 150, borderRadius: radius.md, marginBottom: 4 }} /> : null}
        {m.attachmentUrl && m.attachmentType === 'file' ? (
          <Pressable onPress={() => Linking.openURL(m.attachmentUrl!).catch(() => {})} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <Icon name="document-attach-outline" size={18} color={mine ? colors.onPrimary : colors.primary} />
            <Text variant="caption" color={mine ? colors.onPrimary : colors.primaryDark} style={{ textDecorationLine: 'underline' }} numberOfLines={1}>{m.attachmentName ?? 'Attachment'}</Text>
          </Pressable>
        ) : null}
        {m.body ? <Text variant="body" color={mine ? colors.onPrimary : colors.text}>{m.body}</Text> : null}
        <Text style={{ fontSize: fs(12), color: mine ? colors.bubbleMeta : colors.textMuted, alignSelf: 'flex-end', marginTop: 2 }}>
          {time24(m.createdAt)}{mine && m.readAt ? ' · Read' : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  bubble: { maxWidth: '78%', borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  system: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.sm, marginVertical: spacing.xs },
  composer: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: spacing.xs },
  input: { flex: 1, minHeight: 42, maxHeight: 120, backgroundColor: colors.field, borderRadius: 21, borderWidth: 1, borderColor: colors.borderStrong, paddingHorizontal: spacing.lg, paddingTop: 11, paddingBottom: 11, fontSize: fs(16), color: colors.text, outlineStyle: 'none' } as object,
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.background, borderRadius: radius.md, paddingLeft: spacing.sm },
  archived: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', paddingHorizontal: spacing.lg, backgroundColor: colors.mutedSoft, borderBottomWidth: 1, borderBottomColor: colors.border },
  locked: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
});
