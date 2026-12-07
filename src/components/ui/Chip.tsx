import { Pressable, StyleSheet } from 'react-native';
import { colors, radius, spacing, fs } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export function Chip({ label, selected, onPress, icon, testID }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && !selected && { backgroundColor: colors.backgroundDeep }]}
    >
      {icon ? <Icon name={icon} size={15} color={selected ? colors.onPrimary : colors.primaryDark} /> : null}
      <Text style={[styles.text, selected && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  // Long labels wrap instead of running off screen at larger text sizes.
  text: { fontSize: fs(15), fontWeight: '500', color: colors.text, flexShrink: 1 },
});
