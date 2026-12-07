/**
 * Cross-platform date & time selector (works identically on iOS, Android and web).
 * Days as a horizontal strip, times as a 30-minute grid — all 24-hour, European format.
 */
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, spacing, fs } from '../../theme/tokens';
import { Text } from './Text';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function DateTimeSelector({ value, onChange, days = 45, timeRequired = true, fromDate }: { value: string | null; onChange: (iso: string) => void; days?: number; timeRequired?: boolean; /** First day offered (defaults to today). */ fromDate?: string | null }) {
  const now = new Date();
  const selected = value ? new Date(value) : null;
  const dates = useMemo(() => {
    const out: Date[] = [];
    const start = fromDate ? new Date(fromDate) : new Date();
    start.setHours(0, 0, 0, 0);
    for (let i = 0; i < days; i++) out.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    return out;
  }, [days, fromDate]);
  const times = useMemo(() => {
    const out: { h: number; m: number }[] = [];
    for (let h = 7; h <= 21; h++) for (const m of [0, 30]) out.push({ h, m });
    return out;
  }, []);

  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const pickDate = (d: Date) => {
    const n = new Date(d);
    const h = selected?.getHours() ?? 10;
    const m = selected?.getMinutes() ?? 0;
    n.setHours(h, m, 0, 0);
    if (n.getTime() < now.getTime()) {
      // move to the next available slot today
      const t = times.find((x) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), x.h, x.m).getTime() > now.getTime());
      if (t) n.setHours(t.h, t.m, 0, 0);
    }
    onChange(n.toISOString());
  };
  const pickTime = (t: { h: number; m: number }) => {
    const base = selected ?? dates[0];
    const n = new Date(base.getFullYear(), base.getMonth(), base.getDate(), t.h, t.m, 0, 0);
    onChange(n.toISOString());
  };

  return (
    <View style={{ gap: spacing.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
        {dates.map((d) => {
          const active = selected && sameDay(selected, d);
          const isToday = sameDay(d, now);
          return (
            <Pressable key={d.toISOString()} onPress={() => pickDate(d)} style={[styles.day, active && styles.active]} accessibilityRole="button" accessibilityState={{ selected: !!active }} accessibilityLabel={`${DAY[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`}>
              <Text style={[styles.dayName, active && styles.activeText]}>{isToday ? 'Today' : DAY[d.getDay()]}</Text>
              <Text style={[styles.dayNum, active && styles.activeText]}>{d.getDate()}</Text>
              <Text style={[styles.dayName, active && styles.activeText]}>{MON[d.getMonth()]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {timeRequired ? (
        <View style={styles.grid}>
          {times.map((t) => {
            const base = selected ?? dates[0];
            const slot = new Date(base.getFullYear(), base.getMonth(), base.getDate(), t.h, t.m);
            const past = slot.getTime() < now.getTime();
            const active = selected && selected.getHours() === t.h && selected.getMinutes() === t.m;
            const label = `${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`;
            return (
              <Pressable key={label} disabled={past || !selected} onPress={() => pickTime(t)} style={[styles.time, active && styles.active, (past || !selected) && { opacity: 0.35 }]} accessibilityRole="button" accessibilityState={{ selected: !!active, disabled: past }}>
                <Text style={[styles.timeText, active && styles.activeText]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  day: { width: 62, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  dayName: { fontSize: fs(12), color: colors.textSecondary, fontWeight: '600' },
  dayNum: { fontSize: fs(21), fontWeight: '700', color: colors.text, marginVertical: 1 },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  activeText: { color: colors.onPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  time: { width: '22.5%', minHeight: 40, borderRadius: radius.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  timeText: { fontSize: fs(15), fontWeight: '600', color: colors.text },
});
