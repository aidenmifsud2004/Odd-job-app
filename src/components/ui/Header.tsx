import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '../../theme/tokens';
import { IconButton } from './Button';
import { Text } from './Text';

export function goBack(fallback = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}

/** Simple top bar with a back button, a centred title and an optional right-hand action. */
export function Header({ title, right, onBack, back = true, subtitle }: { title?: string; subtitle?: string; right?: React.ReactNode; onBack?: () => void; back?: boolean }) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>{back ? <IconButton icon="chevron-back" label="Back" onPress={onBack ?? (() => goBack())} /> : null}</View>
      <View style={styles.center}>
        {title ? (
          <Text variant="subheading" numberOfLines={1} align="center">
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text variant="caption" numberOfLines={1} align="center">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xs, minHeight: 52, backgroundColor: colors.background },
  side: { width: 64, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center' },
});
