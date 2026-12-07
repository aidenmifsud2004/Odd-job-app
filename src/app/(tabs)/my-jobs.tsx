import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { JobCard } from '../../components/JobCard';
import { Badge, Button, Card, EmptyState, ErrorState, Icon, IconButton, Loading, SegmentedControl, Text, useFeedback } from '../../components/ui';
import { euro, timeAgo } from '../../domain/format';
import { hiringStatus, workingStatus } from '../../domain/lifecycle';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, radius, spacing } from '../../theme/tokens';

const BUCKETS = ['Needs attention', 'Open', 'In progress', 'Completed', 'Closed'];
const W_BUCKETS = ['Action or update', 'Pending applications', 'Upcoming', 'Completed work', 'Unsuccessful or withdrawn'];

export default function MyJobs() {
  // `?tab=working` (e.g. from the confirmation screen) opens a specific tab.
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const asTab = (t?: string) => (t === 'working' ? 'working' : t === 'hiring' ? 'hiring' : null);
  const [tab, setTab] = useState<'hiring' | 'working'>(asTab(tabParam) ?? 'hiring');
  const [seenParam, setSeenParam] = useState(tabParam);
  if (tabParam !== seenParam) {
    setSeenParam(tabParam);
    const t = asTab(tabParam);
    if (t) setTab(t);
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <Text variant="title" style={{ flexShrink: 1 }}>My jobs</Text>
          <Button title="Calendar" icon="calendar-outline" variant="secondary" size="sm" onPress={() => router.push('/calendar')} testID="open-calendar" />
        </View>
        <SegmentedControl options={[{ value: 'hiring', label: 'Hiring' }, { value: 'working', label: 'Working' }]} value={tab} onChange={setTab} />
      </View>
      {tab === 'hiring' ? <Hiring /> : <Working />}
    </SafeAreaView>
  );
}

function Hiring() {
  const { categories } = useApp();
  const fb = useFeedback();
  const { data, loading, error, refreshing, refresh, reload } = useLoad(async () => {
    const [items, drafts] = await Promise.all([backend.listHiring(), backend.listDrafts()]);
    return { items, drafts };
  }, [], { interval: 10000 });

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const items = data!.items.map((h) => ({ h, s: hiringStatus(h) }));
  const groups = BUCKETS.map((title, i) => ({ title, list: items.filter((x) => x.s.bucket === i) })).filter((g) => g.list.length);

  return (
    <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      {data!.drafts.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="label">Drafts</Text>
          {data!.drafts.map((d) => (
            <Card key={d.id} style={styles.draft}>
              <Icon name="document-outline" size={20} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>{d.title}</Text>
                <Text variant="caption">{`Step ${d.step} of 5 · edited ${timeAgo(d.updatedAt)}`}</Text>
              </View>
              <IconButton
                icon="trash-outline"
                label="Delete draft"
                color={colors.textSecondary}
                onPress={async () => {
                  if (!(await fb.confirm({ title: 'Delete this draft?', confirmLabel: 'Delete', destructive: true }))) return;
                  try {
                    await backend.deleteDraft(d.id);
                    reload();
                  } catch (e) {
                    fb.toast(friendlyError(e), { tone: 'error' });
                  }
                }}
              />
              <Button title="Continue" size="sm" variant="secondary" onPress={() => router.push(`/post-job?draft=${d.id}`)} />
            </Card>
          ))}
        </View>
      ) : null}
      {groups.map((g) => (
        <View key={g.title} style={{ gap: spacing.sm }}>
          <Text variant="label">{g.title}</Text>
          {g.list.map(({ h, s }) => (
            <JobCard
              key={h.job.id}
              job={h.job}
              categories={categories}
              onPress={() => router.push(h.booking && h.booking.status !== 'cancelled' ? `/booking/${h.booking.id}` : `/manage/${h.job.id}`)}
              footer={<StatusFooter label={s.label} tone={s.tone} detail={s.detail} />}
            />
          ))}
        </View>
      ))}
      {!groups.length && !data!.drafts.length ? (
        <EmptyState icon="add-circle-outline" title="You haven’t posted a job yet" body="Need a hand with something? Post a job — it’s free — and choose who helps." action={<Button title="Post a job" icon="add" onPress={() => router.push('/post-job')} />} />
      ) : null}
    </ScrollView>
  );
}

function Working() {
  const { categories } = useApp();
  const { data, loading, error, refreshing, refresh, reload } = useLoad(() => backend.listWorking(), [], { interval: 10000 });
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const items = data!.map((w) => ({ w, s: workingStatus(w) }));
  const pending = data!.reduce((sum, w) => (w.payout && w.payout.status === 'pending' && w.booking && w.booking.status !== 'cancelled' ? sum + w.payout.amountCents : sum), 0);
  const groups = W_BUCKETS.map((title, i) => ({ title, list: items.filter((x) => x.s.bucket === i) })).filter((g) => g.list.length);
  return (
    <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      <View style={styles.pending} accessibilityLabel={`Pending payments ${euro(pending)}`}>
        <Icon name="wallet-outline" size={18} color={colors.primaryDark} />
        <Text variant="body" style={{ flex: 1 }}>Pending payments</Text>
        <Text variant="bodyStrong" testID="pending-payments">{euro(pending)}</Text>
      </View>
      {groups.map((g) => (
        <View key={g.title} style={{ gap: spacing.sm }}>
          <Text variant="label">{g.title}</Text>
          {g.list.map(({ w, s }) => (
            <JobCard
              key={w.application.id}
              job={{ ...w.job, priceCents: w.booking?.amountCents ?? w.application.amountCents }}
              categories={categories}
              onPress={() => router.push(w.booking ? `/booking/${w.booking.id}` : w.application.status === 'pending' || w.application.status === 'countered' ? `/application/${w.application.id}` : `/job/${w.job.id}`)}
              footer={<StatusFooter label={s.label} tone={s.tone} detail={s.detail} />}
            />
          ))}
        </View>
      ))}
      {!groups.length ? (
        <EmptyState icon="search-outline" title="No applications yet" body="Browse Explore to find jobs near you or online, and apply in a couple of taps." action={<Button title="Explore jobs" icon="compass-outline" onPress={() => router.push('/')} />} />
      ) : null}
    </ScrollView>
  );
}

function StatusFooter({ label, tone, detail }: { label: string; tone: Parameters<typeof Badge>[0]['tone']; detail: string }) {
  return (
    <View style={styles.footer}>
      <Badge label={label} tone={tone} small />
      <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  head: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.xl },
  draft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  pending: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
});
