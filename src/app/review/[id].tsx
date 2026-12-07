import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar, Button, Chip, ErrorState, Header, Input, Loading, Notice, Screen, StarInput, Text, useFeedback } from '../../components/ui';
import { MAX_REVIEW_TAGS, tagAllowed, tagsForRating, type ReviewRole } from '../../domain/reviewTags';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useLoad } from '../../state/useLoad';
import { colors, spacing } from '../../theme/tokens';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fb = useFeedback();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const { data: b, loading, error, reload } = useLoad(() => backend.getBooking(id), [id], { live: false });

  if (loading && !b) return <Screen header={<Header title="Leave a review" />}><Loading /></Screen>;
  if (error || !b) return <Screen header={<Header title="Leave a review" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;
  const other = b.viewerRole === 'customer' ? b.worker : b.customer;
  const role: ReviewRole = b.viewerRole === 'customer' ? 'customer_to_worker' : 'worker_to_customer';
  const offered = tagsForRating(role, rating);
  const toggle = (id: string) => setTags((t) => (t.includes(id) ? t.filter((x) => x !== id) : t.length >= MAX_REVIEW_TAGS ? t : [...t, id]));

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
      await backend.submitReview(b.id, rating, body.trim() || null, tags.filter((t) => tagAllowed(role, rating, t)));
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
      {rating ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
          <Text variant="label">{rating >= 4 ? 'What went well? (optional)' : rating <= 2 ? 'What could have been better? (optional)' : 'Anything stand out? (optional)'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {offered.map((t) => (
              <Chip key={t.id} label={t.label} icon={tags.includes(t.id) ? 'checkmark' : t.positive ? 'thumbs-up-outline' : 'thumbs-down-outline'} selected={tags.includes(t.id)} onPress={() => toggle(t.id)} testID={`review-tag-${t.id}`} />
            ))}
          </View>
          <Text variant="caption">{`Choose as many as apply (up to ${MAX_REVIEW_TAGS}).`}</Text>
          {rating <= 2 ? (
            <Notice icon="shield-outline" tone="warning">
              <Text variant="caption" color={colors.text}>Did something make you feel unsafe? Please don’t put it in a review — report it privately instead.</Text>
              <Pressable onPress={() => router.push(`/safety/${b.id}`)} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text variant="bodyStrong" color={colors.primaryDark}>Report a safety concern</Text>
              </Pressable>
            </Notice>
          ) : null}
        </View>
      ) : null}
      <View style={{ marginTop: spacing.xl, gap: spacing.lg }}>
        <Input label="Write a review (optional)" value={body} onChangeText={setBody} multiline maxLength={1000} counter placeholder="What went well? Anything others should know?" testID="review-body" />
        <Notice icon="eye-off-outline">Reviews are double-blind: neither of you sees the other’s review until you’ve both submitted, or 7 days have passed since completion.</Notice>
      </View>
    </Screen>
  );
}
