import { router } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileView } from '../../components/ProfileView';
import { Button, ErrorState, IconButton, Loading, Screen, Text } from '../../components/ui';
import { backend } from '../../services/backend';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, spacing } from '../../theme/tokens';

export default function ProfileTab() {
  const { session } = useApp();
  const { data, loading, error, reload, refreshing, refresh } = useLoad(() => backend.getProfileDetails(session!.userId), [session?.userId]);
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
      <Text variant="title">Profile</Text>
      <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
    </View>
  );
  if (loading && !data) return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>{header}<Loading /></SafeAreaView>;
  if (error || !data) return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>{header}<ErrorState message={error ?? ''} onRetry={reload} /></SafeAreaView>;
  return (
    <Screen header={header} onRefresh={refresh} refreshing={refreshing}>
      <ProfileView d={data} own actions={<Button title="Edit profile" icon="create-outline" variant="secondary" size="sm" onPress={() => router.push('/profile-edit')} testID="edit-profile" />} />
    </Screen>
  );
}
