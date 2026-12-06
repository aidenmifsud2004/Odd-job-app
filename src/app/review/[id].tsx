import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Avatar, Button, ErrorState, Header, Input, Loading, Notice, Screen, StarInput, Text, useFeedback } from '../../components/ui';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useLoad } from '../../state/useLoad';
import { spacing } from '../../theme/tokens';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fb = useFeedback();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: b, loading, error, reload } = useLoad(() => backend.getBooking(id), [id], { live: false });

  if (loading && !b) return <Screen header={<Header title="Leave a review" />}><Loading /></Screen>;
  if (error || !b) return <Screen header={<Header title="Leave a review" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;
  const other = b.viewerRole === 'customer' ? b.worker : b.customer;

  if (!b.review.canReview) {
    return (
      <Screen header={<Header title="Leave a review" />}>
        <Notice>{b.review.submitted ? 'You’ve already reviewed this job. Thank you!' : b.status !== 'completed' ? 'You can leave a review once the job is complete.' : 'The review window for this job has closed.'}</Notice>
      </Screen>
    );
  }

  const submit = async () => {
    if (!rating) return fb.toast('Please choose a star rating', { tone: 'error' });
    setBusy(true);
    try {
      await backend.submitReview(b.id, rating, body.trim() || null);
      router.replace({ pathname: '/done', params: { kind: 'reviewed', id: b.id, tab: b.viewerRole === 'customer' ? 'hiring' : 'working' } });
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header title="Leave a review" />} footer={<Button title="Submit review" size="lg" full loading={busy} onPress={submit} testID="submit-review" />}>
      <View style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.lg }}>
        <Avatar name={other.name} url={other.avatarUrl} size={72} />
        <Text variant="heading" align="center">{`How was ${b.viewerRole === 'customer' ? 'working with' : 'your job for'} ${other.name}?`}</Text>
        <Text variant="caption" align="center">{b.job.title}</Text>
        <StarInput value={rating} onChange={setRating} />
      </View>
      <View style={{ marginTop: spacing.xl, gap: spacing.lg }}>
        <Input label="Write a review (optional)" value={body} onChangeText={setBody} multiline maxLength={1000} counter placeholder="What went well? Anything others should know?" testID="review-body" />
        <Notice icon="eye-off-outline">Reviews are double-blind: neither of you sees the other’s review until you’ve both submitted, or 7 days have passed since completion.</Notice>
      </View>
    </Screen>
  );
}
