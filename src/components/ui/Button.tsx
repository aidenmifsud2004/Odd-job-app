import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors, radius, spacing, touch, fs } from '../../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

export interface ButtonProps {
  title: string;
  onPress?: () => void | Promise<void>;
  variant?: Variant;
  size?: 'md' | 'sm' | 'lg';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
  testID?: string;
}

const palette: Record<Variant, { bg: string; bgPressed: string; fg: string; border?: string }> = {
  primary: { bg: colors.primary, bgPressed: colors.primaryPressed, fg: colors.onPrimary },
  secondary: { bg: colors.primarySoft, bgPressed: colors.primarySoftPressed, fg: colors.primaryDark },
  outline: { bg: 'transparent', bgPressed: colors.backgroundDeep, fg: colors.primaryDark, border: colors.borderStrong },
  ghost: { bg: 'transparent', bgPressed: colors.backgroundDeep, fg: colors.primaryDark },
  danger: { bg: colors.dangerSoft, bgPressed: colors.dangerSoftPressed, fg: colors.danger },
};

export function Button({ title, onPress, variant = 'primary', size = 'md', icon, loading, disabled, full, style, accessibilityHint, testID }: ButtonProps) {
  const p = palette[variant];
  const h = size === 'lg' ? 54 : size === 'sm' ? 36 : touch.min + 4;
  const isDisabled = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPress={onPress}
      hitSlop={size === 'sm' ? 6 : 0}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: h,
          backgroundColor: pressed ? p.bgPressed : p.bg,
          borderColor: p.border ?? 'transparent',
          borderWidth: p.border ? 1 : 0,
          paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl,
          opacity: disabled && !loading ? 0.45 : 1,
          alignSelf: full ? 'stretch' : 'auto',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={size === 'sm' ? 16 : 19} color={p.fg} /> : null}
          <Text variant="bodyStrong" color={p.fg} style={size === 'sm' ? { fontSize: fs(15) } : size === 'lg' ? { fontSize: fs(16) } : null}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color = colors.text, badge, size = 22, style, testID }: { icon: IconName; onPress?: () => void; label: string; color?: string; badge?: number; size?: number; style?: ViewStyle; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: colors.backgroundDeep }, style]}
    >
      <Icon name={icon} size={size} color={color} />
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconBtn: { width: touch.min, height: touch.min, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 6,
    right: 5,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  badgeText: { color: colors.onPrimary, fontSize: fs(12), fontWeight: '700' },
});
