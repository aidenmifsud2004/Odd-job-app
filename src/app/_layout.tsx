import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SafetyWatcher } from '../components/SafetyWatcher';
import { UpdateChecker } from '../components/UpdateChecker';
import { FeedbackProvider } from '../components/ui/Feedback';
import { Loading } from '../components/ui/States';
import { AppProvider, useApp } from '../state/AppProvider';
import { ExploreProvider } from '../state/ExploreStore';
import { appearance, colors } from '../theme/tokens';
import { watchSystemAppearance } from '../theme/prefs';

function AuthGate() {
  const { ready, session } = useApp();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const inAuth = segments[0] === '(auth)';
    if (!session && !inAuth) router.replace('/welcome');
    else if (session && inAuth) router.replace('/');
  }, [ready, session, segments, router]);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Loading />
      </View>
    );
  }
  return (
    <>
      {session ? <SafetyWatcher /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        <Stack.Screen name="post-job" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="checkout/[id]" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="done" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  // "Match my phone": restyle when the phone switches between light and dark.
  useEffect(() => watchSystemAppearance(appearance.prefs.theme), []);
  return (
    <SafeAreaProvider>
      <StatusBar style={colors.isDark ? 'light' : 'dark'} />
      <AppProvider>
        <ExploreProvider>
          <FeedbackProvider>
            <AuthGate />
            <UpdateChecker />
          </FeedbackProvider>
        </ExploreProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
