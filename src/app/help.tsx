import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EmptyState, Header, Icon, Notice, Screen, SearchField, Text } from '../components/ui';
import { FAQ, fillFaq } from '../content/faq';
import { euro } from '../domain/format';
import { useApp } from '../state/AppProvider';
import { colors, radius, spacing } from '../theme/tokens';

/** Searchable help centre. Content lives in src/content/faq.ts. */
export default function Help() {
  const { settings } = useApp();
  const [query, setQuery] = useState('');
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [openQ, setOpenQ] = useState<string | null>(null);
  const vars = { fee: `${settings.bookingFeeBps / 100}%`, minFee: euro(settings.minBookingFeeCents), minJob: euro(settings.minJobCents, { compact: true }), releaseHours: settings.completionWindowHours, reviewDays: settings.reviewWindowDays };

  const cats = useMemo(
    () => FAQ.map((c) => ({ ...c, items: c.items.map((i) => ({ q: fillFaq(i.q, vars), a: fillFaq(i.a, vars) })) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings],
  );
  const q = query.trim().toLowerCase();
  const results = q
    ? cats.flatMap((c) => c.items.filter((i) => q.split(/\s+/).every((w) => `${i.q} ${i.a}`.toLowerCase().includes(w))).map((i) => ({ ...i, cat: c.title })))
    : [];

  return (
    <Screen header={<Header title="Help centre" />}>
      <SearchField value={query} onChange={setQuery} placeholder="Search help" testID="help-search" />
      {q ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          <Text variant="caption">{`${results.length} result${results.length === 1 ? '' : 's'}`}</Text>
          {results.length ? (
            results.map((r) => <Question key={r.q} q={r.q} a={r.a} sub={r.cat} open={openQ === r.q} onToggle={() => setOpenQ(openQ === r.q ? null : r.q)} />)
          ) : (
            <EmptyState icon="help-buoy-outline" title="Nothing found" body="Try another word, like “fee”, “review” or “address”." />
          )}
        </View>
      ) : (
        <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          {cats.map((c) => {
            const open = openCat === c.id;
            return (
              <View key={c.id} style={styles.cat}>
                <Pressable onPress={() => setOpenCat(open ? null : c.id)} style={styles.catHead} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`help-cat-${c.id}`}>
                  <View style={styles.catIcon}><Icon name={c.icon} size={20} color={colors.primaryDark} /></View>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{c.title}</Text>
                  <Text variant="caption">{c.items.length}</Text>
                  <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
                </Pressable>
                {open ? (
                  <View style={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.sm, gap: spacing.xs }}>
                    {c.items.map((i) => <Question key={i.q} q={i.q} a={i.a} open={openQ === i.q} onToggle={() => setOpenQ(openQ === i.q ? null : i.q)} />)}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
      <Notice style={{ marginTop: spacing.xl }} icon="flask-outline">Odd Job is in beta. Payments are simulated, and demo jobs and people are fictional and labelled “Demo”.</Notice>
    </Screen>
  );
}

function Question({ q, a, sub, open, onToggle }: { q: string; a: string; sub?: string; open: boolean; onToggle: () => void }) {
  return (
    <View style={styles.q}>
      <Pressable onPress={onToggle} style={styles.qHead} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={q}>
        <View style={{ flex: 1, gap: 2 }}>
          {sub ? <Text variant="caption">{sub}</Text> : null}
          <Text variant="bodyStrong">{q}</Text>
        </View>
        <Icon name={open ? 'remove' : 'add'} size={20} color={colors.primaryDark} />
      </Pressable>
      {open ? <Text variant="body" style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>{a}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cat: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  catHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 56 },
  catIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  q: { backgroundColor: colors.background, borderRadius: radius.md },
  qHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 48 },
});
