import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alreadyTried, applyUpdate, latestBuild, runningBuild } from '../services/updates';
import { colors, radius, shadow, spacing } from '../theme/tokens';
import { Icon } from './ui/Icon';
import { Text } from './ui/Text';

/** Reload straight away if the app was in the background at least this long. */
const AWAY_RELOAD_MS = 5 * 60 * 1000;
/** Look for a new version this often while the app is open. */
const POLL_MS = 30 * 60 * 1000;

/**
 * Web only. Checks for a newer version when the app opens, when it comes back
 * to the foreground and every 30 minutes. On opening (or after being away for
 * a while) it reloads automatically; otherwise it shows a small "Update" banner
 * so nobody loses something they are typing. Saved data is always kept.
 */
export function UpdateChecker() {
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    const current = runningBuild();
    if (Platform.OS !== 'web' || !current) return;
    let stopped = false;
    const check = async (autoReload: boolean) => {
      const latest = await latestBuild();
      if (stopped || !latest || latest.build === current) return;
      if (autoReload && !alreadyTried(latest.build)) {
        await applyUpdate(latest.build);
        return;
      }
      setReady(latest.build);
    };
    check(true); // just opened: nothing to lose yet
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
      hiddenAt.current = null;
      check(away >= AWAY_RELOAD_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    // iPhone home-screen apps are often restored from memory: treat that like coming back.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) check(true);
    };
    window.addEventListener('pageshow', onPageShow);
    const timer = setInterval(() => check(false), POLL_MS);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      clearInterval(timer);
    };
  }, []);

  if (!ready) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + spacing.sm }]}>
      <Pressable
        onPress={() => {
          if (busy) return;
          setBusy(true);
          applyUpdate(ready);
        }}
        accessibilityRole="button"
        accessibilityLabel="A new version of Odd Job is ready. Tap to update. Your saved data is kept."
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
        testID="update-banner"
      >
        <Icon name="refresh-outline" size={20} color={colors.onPrimary} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" color={colors.onPrimary}>{busy ? 'Updating…' : 'A new version is ready'}</Text>
          <Text variant="caption" color={colors.onPrimary}>Tap to update. Your saved data is kept.</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.lg, right: spacing.lg, zIndex: 1000, alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    ...shadow.raised,
  },
});
