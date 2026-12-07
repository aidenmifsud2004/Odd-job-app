import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors, radius, spacing, fs } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[{ height: 1, backgroundColor: colors.border }, style]} />;
}

export function Section({ title, children, action, style }: { title?: string; children: React.ReactNode; action?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ gap: spacing.sm, marginTop: spacing.xl }, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="subheading">{title}</Text>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function InfoRow({ icon, label, value, last }: { icon: IconName; label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.infoRow, !last && styles.infoBorder]}>
      <View style={styles.infoIcon}>
        <Icon name={icon} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="caption">{label}</Text>
        <Text variant="bodyStrong">{value}</Text>
      </View>
    </View>
  );
}

export function ListRow({ icon, title, subtitle, onPress, right, danger, testID }: { icon?: IconName; title: string; subtitle?: string; onPress?: () => void; right?: React.ReactNode; danger?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.listRow, pressed && onPress && { backgroundColor: colors.backgroundDeep }]}
    >
      {icon ? <Icon name={icon} size={20} color={danger ? colors.danger : colors.primary} /> : null}
      <View style={{ flex: 1 }}>
        <Text variant="body" color={danger ? colors.danger : colors.text}>
          {title}
        </Text>
        {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={colors.textMuted} /> : null)}
    </Pressable>
  );
}

export function Notice({ icon = 'information-circle-outline', children, tone = 'primary', style }: { icon?: IconName; children: React.ReactNode; tone?: 'primary' | 'warning' | 'success' | 'danger'; style?: ViewStyle }) {
  const map = {
    primary: { bg: colors.primarySoft, fg: colors.primaryDark },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    success: { bg: colors.successSoft, fg: colors.success },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
  }[tone];
  return (
    <View style={[styles.notice, { backgroundColor: map.bg }, style]}>
      <Icon name={icon} size={18} color={map.fg} />
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Text variant="caption" color={colors.text}>{children}</Text> : children}</View>
    </View>
  );
}

export function Wordmark({ size = 24 }: { size?: number }) {
  return (
    <Text style={{ fontSize: size, lineHeight: Math.round(size * 1.2), fontWeight: '800', letterSpacing: -0.8, color: colors.text }} accessibilityRole="header" accessibilityLabel="Odd Job">
      odd job<Text style={{ color: colors.primary, fontSize: size, fontWeight: '800' }}>.</Text>
    </Text>
  );
}

export function BetaPill({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Beta: all payments are simulated" style={styles.beta} hitSlop={6}>
      <Text style={styles.betaText}>BETA</Text>
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({ options, value, onChange, testID }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string }) {
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(o.value)} style={[styles.segItem, active && styles.segActive]} testID={testID ? `${testID}-${o.value}` : undefined}>
            <Text style={[styles.segText, active && { color: colors.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressSteps({ step, total, label }: { step: number; total: number; label: string }) {
  return (
    <View style={{ gap: spacing.sm }} accessibilityLabel={`Step ${step} of ${total}: ${label}`}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: total }).map((_, i) => (
          <View key={i} style={[styles.progressSeg, i < step && { backgroundColor: colors.primary }]} />
        ))}
      </View>
      <Text variant="label">{`Step ${step} of ${total} · ${label}`}</Text>
    </View>
  );
}

export function KeyValue({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={styles.kv}>
      <Text variant={strong ? 'bodyStrong' : 'body'} color={muted ? colors.textSecondary : colors.text} style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant={strong ? 'bodyStrong' : 'body'} color={muted ? colors.textSecondary : colors.text}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  infoRow: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md, alignItems: 'center' },
  infoBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  infoIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14, paddingHorizontal: spacing.lg, minHeight: 52 },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, alignItems: 'flex-start' },
  beta: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2, marginLeft: 6 },
  betaText: { fontSize: fs(12), fontWeight: '800', color: colors.primaryDark, letterSpacing: 0.8 },
  segment: { flexDirection: 'row', backgroundColor: colors.backgroundDeep, borderRadius: radius.pill, padding: 3 },
  segItem: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  segActive: { backgroundColor: colors.surface, shadowColor: `rgb(${colors.shadowRgb})`, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontSize: fs(15), fontWeight: '600', color: colors.textSecondary },
  progressSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  kv: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 5 },
});
