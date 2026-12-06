import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FeedbackProvider } from '../components/ui/Feedback';
import { Loading } from '../components/ui/States';
import { AppProvider, useApp } from '../state/AppProvider';
import { ExploreProvider } from '../state/ExploreStore';
import { colors } from '../theme/tokens';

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
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      <Stack.Screen name="post-job" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="checkout/[id]" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="done" options={{ animation: 'fade', gestureEnabled: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppProvider>
        <ExploreProvider>
          <FeedbackProvider>
            <AuthGate />
          </FeedbackProvider>
        </ExploreProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
