import { StyleSheet, View } from 'react-native';
import type { Tone } from '../../domain/status';
import { colors, radius, spacing, fs } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/**
 * Status colours always come with text and an icon, so meaning never depends
 * on colour alone (colour-blind friendly). Pass `icon` to override the default.
 */
const tones: Record<Tone, { bg: string; fg: string; icon?: IconName }> = {
  neutral: { bg: colors.neutralSoft, fg: colors.text },
  primary: { bg: colors.primarySoft, fg: colors.primaryDark },
  success: { bg: colors.successSoft, fg: colors.success, icon: 'checkmark-circle-outline' },
  warning: { bg: colors.warningSoft, fg: colors.warning, icon: 'time-outline' },
  danger: { bg: colors.dangerSoft, fg: colors.danger, icon: 'alert-circle-outline' },
  muted: { bg: colors.mutedSoft, fg: colors.textSecondary },
};

export function Badge({ label, tone = 'neutral', icon: iconProp, small, plain }: { label: string; tone?: Tone; icon?: IconName; small?: boolean; plain?: boolean }) {
  const t = tones[tone];
  const icon = iconProp ?? (plain ? undefined : t.icon);
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, small && styles.small]}>
      {icon ? <Icon name={icon} size={small ? 12 : 14} color={t.fg} /> : null}
      <Text style={[styles.text, { color: t.fg }, small && { fontSize: fs(12) }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  small: { paddingHorizontal: 6, paddingVertical: 2 },
  text: { fontSize: fs(13), fontWeight: '600' },
});
