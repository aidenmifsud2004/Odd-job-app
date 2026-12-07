import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, EmptyState, ErrorState, Header, Icon, IconButton, Loading, Notice, Screen, Section, SegmentedControl, Text } from '../components/ui';
import { buildCalendar, dayKey, dayMarkers, entriesOn, filterRole, monthGrid, overlappingKeys, unscheduled, upcoming, type CalendarEntry, type CalendarRole } from '../domain/calendar';
import { dateLong, time24 } from '../domain/format';
import { backend } from '../services/backend';
import { useLoad } from '../state/useLoad';
import { appearance, colors, fs, radius, spacing } from '../theme/tokens';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BIG = appearance.scale > 1.05;

/** Hiring and Working are told apart by icon and text, not only colour. */
const ROLE = {
  hiring: { label: 'Hiring', icon: 'briefcase-outline', tone: 'primary' },
  working: { label: 'Working', icon: 'hammer-outline', tone: 'success' },
} as const;

export default function CalendarScreen() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [h, w] = await Promise.all([backend.listHiring(), backend.listWorking()]);
    return buildCalendar(h, w);
  }, [], { interval: 15000 });
  const [filter, setFilter] = useState<'all' | CalendarRole>('all');
  const today = new Date();
  const [month, setMonth] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [selected, setSelected] = useState<Date | null>(null);

  const entries = useMemo(() => filterRole(data ?? [], filter), [data, filter]);
  const markers = useMemo(() => dayMarkers(entries), [entries]);
  const overlaps = useMemo(() => overlappingKeys(data ?? []), [data]);
  const weeks = monthGrid(month.y, month.m);

  if (loading && !data) return <Screen header={<Header title="Calendar" />}><Loading /></Screen>;
  if (error && !data) return <Screen header={<Header title="Calendar" />}><ErrorState message={error} onRetry={reload} /></Screen>;

  const shift = (n: number) => {
    const d = new Date(month.y, month.m + n, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
    setSelected(null);
  };
  const dayList = selected ? entriesOn(entries, selected) : [];
  const next = upcoming(entries).slice(0, 20);
  const loose = unscheduled(entries);

  return (
    <Screen header={<Header title="Calendar" subtitle="Your bookings and posted jobs" />}>
      <SegmentedControl
        options={[{ value: 'all', label: 'All' }, { value: 'hiring', label: 'Hiring' }, { value: 'working', label: 'Working' }]}
        value={filter}
        onChange={(v) => setFilter(v)}
        testID="calendar-filter"
      />

      <View style={styles.monthHead}>
        <IconButton icon="chevron-back" label="Previous month" onPress={() => shift(-1)} />
        <Text variant="subheading" accessibilityRole="header">{`${MONTHS[month.m]} ${month.y}`}</Text>
        <IconButton icon="chevron-forward" label="Next month" onPress={() => shift(1)} />
      </View>
      <View style={styles.grid} testID="calendar-grid">
        <View style={styles.week}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={styles.weekday} accessibilityElementsHidden>{BIG ? w[0] : w}</Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={dayKey(week[0])} style={styles.week}>
            {week.map((d) => {
              const k = dayKey(d);
              const m = markers.get(k);
              const inMonth = d.getMonth() === month.m;
              const isToday = k === dayKey(today);
              const isSel = selected && k === dayKey(selected);
              const parts = [dateLong(d), m?.hiring ? `${m.hiring} hiring` : null, m?.working ? `${m.working} working` : null].filter(Boolean).join(', ');
              return (
                <Pressable
                  key={k}
                  onPress={() => setSelected(isSel ? null : d)}
                  style={[styles.day, isToday && styles.today, isSel && styles.dayActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !!isSel }}
                  accessibilityLabel={isToday ? `Today, ${parts}` : parts}
                  testID={`cal-day-${k}`}
                >
                  <Text style={[styles.dayNum, !inMonth && { color: colors.textMuted }, isSel && { color: colors.onPrimary }]}>{d.getDate()}</Text>
                  <View style={styles.dots}>
                    {m?.hiring ? <View style={[styles.dotHiring, isSel && { backgroundColor: colors.onPrimary }]} /> : null}
                    {m?.working ? <View style={[styles.dotWorking, isSel && { borderColor: colors.onPrimary }]} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.legendItem}><View style={styles.dotHiring} /><Text variant="caption">Hiring (filled)</Text></View>
        <View style={styles.legendItem}><View style={styles.dotWorking} /><Text variant="caption">Working (ring)</Text></View>
      </View>

      {selected ? (
        <Section title={dateLong(selected)}>
          {dayList.length ? (
            <View style={{ gap: spacing.sm }}>{dayList.map((x) => <EntryRow key={`${x.entry.key}-${x.at}`} e={x.entry} at={x.at} dayIndex={x.dayIndex} overlap={overlaps.has(x.entry.key)} />)}</View>
          ) : (
            <Text variant="caption">Nothing on this day.</Text>
          )}
        </Section>
      ) : null}

      <Section title="Upcoming">
        {next.length ? (
          <View style={{ gap: spacing.sm }}>{next.map((x) => <EntryRow key={`${x.entry.key}-${x.at}`} e={x.entry} at={x.at} showDate overlap={overlaps.has(x.entry.key)} />)}</View>
        ) : (
          <EmptyState icon="calendar-clear-outline" title="Nothing scheduled" body="Booked jobs with a date, multi-day jobs and remote deadlines appear here." />
        )}
      </Section>

      {loose.length ? (
        <Section title="Unscheduled">
          <Text variant="caption" style={{ marginBottom: spacing.sm }}>ASAP and flexible jobs without a confirmed time. Agree a time in the booking chat.</Text>
          <View style={{ gap: spacing.sm }}>{loose.map((e) => <EntryRow key={e.key} e={e} at={null} overlap={false} />)}</View>
        </Section>
      ) : null}

      <Notice style={{ marginTop: spacing.xl }} icon="information-circle-outline">
        Overlapping bookings are flagged but never blocked. This calendar stays inside Odd Job; it isn’t synced with your phone’s calendar.
      </Notice>
    </Screen>
  );
}

function EntryRow({ e, at, showDate, dayIndex, overlap }: { e: CalendarEntry; at: number | null; showDate?: boolean; dayIndex?: number; overlap: boolean }) {
  const r = ROLE[e.role];
  const when =
    at == null
      ? e.scheduleType === 'asap' ? 'ASAP · no confirmed time' : 'Flexible · no confirmed time'
      : e.kind === 'deadline'
        ? `Due by ${showDate ? `${dateLong(at)}, ` : ''}${time24(at)}`
        : `${showDate ? `${dateLong(at)}, ` : ''}${time24(at)}–${time24(e.slots.find((s) => s.start === at)?.end ?? at)}`;
  const day = e.multiDay ? `Day ${(dayIndex ?? e.slots.findIndex((s) => s.start === at)) + 1} of ${e.days}` : null;
  return (
    <Pressable
      onPress={() => router.push(e.link as never)}
      style={({ pressed }) => [styles.entry, e.role === 'working' && styles.entryWorking, pressed && { backgroundColor: colors.surfacePressed }]}
      accessibilityRole="button"
      accessibilityLabel={[r.label, e.title, when, day, e.statusLabel, e.otherName ? `with ${e.otherName}` : null, overlap ? 'overlaps another booking' : null, e.isDemo ? 'demo' : null].filter(Boolean).join(', ')}
      testID={`cal-entry-${e.title}`}
    >
      <View style={styles.entryIcon}><Icon name={r.icon} size={20} color={colors.primaryDark} /></View>
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap', alignItems: 'center' }}>
          <Badge label={r.label} tone={r.tone} icon={r.icon} small plain />
          {e.multiDay ? <Badge label="Multi-day" tone="neutral" icon="calendar-number-outline" small /> : null}
          {e.remote ? <Badge label="Remote" tone="neutral" icon="laptop-outline" small /> : null}
          {e.isDemo ? <Badge label="Demo" tone="muted" small /> : null}
          {overlap ? <Badge label="Overlaps" tone="warning" icon="warning-outline" small /> : null}
        </View>
        <Text variant="bodyStrong" numberOfLines={2}>{e.title}</Text>
        <Text variant="caption">{[when, day].filter(Boolean).join(' · ')}</Text>
        <Text variant="caption">{[e.statusLabel, e.otherName ? `with ${e.otherName}` : null].filter(Boolean).join(' · ')}</Text>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const CELL = BIG ? 46 : 44;
const styles = StyleSheet.create({
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  grid: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xs, borderWidth: 1, borderColor: colors.border },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: fs(12), fontWeight: '600', color: colors.textSecondary, paddingVertical: spacing.xs },
  day: { flex: 1, minHeight: CELL + fs(6), alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, margin: 1, gap: 2 },
  today: { borderWidth: 1.5, borderColor: colors.borderStrong },
  dayActive: { backgroundColor: colors.primary },
  dayNum: { fontSize: fs(15), fontWeight: '600', color: colors.text },
  dots: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center' },
  dotHiring: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primaryDark },
  dotWorking: { width: 8, height: 8, borderRadius: 4, borderWidth: 2, borderColor: colors.success },
  legend: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.sm, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  entry: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primaryDark },
  entryWorking: { borderLeftColor: colors.success, borderStyle: 'solid' },
  entryIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
