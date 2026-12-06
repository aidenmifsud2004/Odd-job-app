import { useLocalSearchParams } from 'expo-router';
import { ProfileView } from '../../components/ProfileView';
import { ErrorState, Header, IconButton, Loading, Screen, useFeedback } from '../../components/ui';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useApp();
  const fb = useFeedback();
  const { data, loading, error, reload } = useLoad(() => backend.getProfileDetails(id), [id], { live: false });
  const isMe = session?.userId === id;

  const more = async () => {
    const reason = await fb.prompt({ title: `Report ${data?.profile.name ?? 'this person'}`, message: 'Tell us briefly what’s wrong. You can also block them so you no longer see each other’s jobs.', confirmLabel: 'Report', input: { label: 'Reason' } });
    if (!reason) return;
    try {
      await backend.report('user', id, reason);
      const block = await fb.confirm({ title: 'Also block this person?', message: 'You won’t see each other’s jobs and can’t apply to each other.', confirmLabel: 'Block', cancelLabel: 'Not now', destructive: true });
      if (block) await backend.blockUser(id);
      fb.toast(block ? 'Reported and blocked' : 'Report sent');
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  return (
    <Screen header={<Header title="Profile" right={!isMe && data && !data.profile.isDemo ? <IconButton icon="ellipsis-horizontal" label="Report or block" onPress={more} /> : null} />}>
      {loading && !data ? <Loading /> : error || !data ? <ErrorState message={error ?? ''} onRetry={reload} /> : <ProfileView d={data} />}
    </Screen>
  );
}
