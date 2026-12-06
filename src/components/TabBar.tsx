import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/AppProvider';
import { colors, shadow, spacing } from '../theme/tokens';
import { Icon, type IconName } from './ui/Icon';
import { Text } from './ui/Text';

const TABS: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  index: { label: 'Explore', icon: 'compass-outline', iconActive: 'compass' },
  'my-jobs': { label: 'My jobs', icon: 'briefcase-outline', iconActive: 'briefcase' },
  inbox: { label: 'Inbox', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  profile: { label: 'Profile', icon: 'person-circle-outline', iconActive: 'person-circle' },
};

/** Bottom navigation with a raised, circular "Post a job" button in the centre. */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { unread } = useApp();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        if (route.name === 'new') {
          return (
            <View key={route.key} style={styles.item}>
              <Pressable
                testID="tab-post"
                accessibilityRole="button"
                accessibilityLabel="Post a job"
                onPress={() => router.push('/post-job')}
                style={({ pressed }) => [styles.fab, pressed && { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.96 }] }]}
              >
                <Icon name="add" size={30} color={colors.white} />
              </Pressable>
              <Text style={[styles.label, { marginTop: 2 }]}>Post a job</Text>
            </View>
          );
        }
        const t = TABS[route.name];
        if (!t) return null;
        const badge = route.name === 'inbox' ? unread.messages : 0;
        return (
          <Pressable
            key={route.key}
            testID={`tab-${route.name}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={t.label}
            onPress={() => {
              if (!focused) navigateToTab(route.key);
            }}
            style={styles.item}
          >
            <View>
              <Icon name={focused ? t.iconActive : t.icon} size={24} color={focused ? colors.primary : colors.textSecondary} />
              {badge ? <View style={styles.dot} /> : null}
            </View>
            <Text style={[styles.label, focused && { color: colors.primaryDark, fontWeight: '700' }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    ...Platform.select({ web: { boxShadow: '0 -2px 12px rgba(48,38,62,0.05)' }, default: {} }),
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, minHeight: 48 },
  label: { fontSize: 11, color: colors.textSecondary, fontWeight: '500' },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -28,
    borderWidth: 4,
    borderColor: colors.background,
    ...shadow.raised,
  },
  dot: { position: 'absolute', top: -1, right: -3, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, borderWidth: 1.5, borderColor: colors.surface },
});
