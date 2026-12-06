import { StyleSheet, View } from 'react-native';
import type { Tone } from '../../domain/status';
import { colors, radius, spacing } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

const tones: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: '#E6E0F0', fg: colors.text },
  primary: { bg: colors.primarySoft, fg: colors.primaryDark },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  muted: { bg: '#ECE8F2', fg: colors.textSecondary },
};

export function Badge({ label, tone = 'neutral', icon, small }: { label: string; tone?: Tone; icon?: IconName; small?: boolean }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, small && styles.small]}>
      {icon ? <Icon name={icon} size={small ? 11 : 13} color={t.fg} /> : null}
      <Text style={[styles.text, { color: t.fg }, small && { fontSize: 11 }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  small: { paddingHorizontal: 6, paddingVertical: 2 },
  text: { fontSize: 12, fontWeight: '600' },
});
