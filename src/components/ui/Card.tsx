import { Pressable, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';
import { colors, radius, shadow, spacing } from '../../theme/tokens';

export function Card({ style, children, padded = true, ...rest }: ViewProps & { padded?: boolean }) {
  return (
    <View {...rest} style={[styles.card, padded && styles.padded, style]}>
      {children}
    </View>
  );
}

export function PressableCard({ onPress, style, children, accessibilityLabel, testID }: { onPress: () => void; style?: ViewStyle; children: React.ReactNode; accessibilityLabel?: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.card, styles.padded, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, ...shadow.card },
  padded: { padding: spacing.lg },
  pressed: { backgroundColor: colors.surfacePressed, transform: [{ scale: 0.995 }] },
});
