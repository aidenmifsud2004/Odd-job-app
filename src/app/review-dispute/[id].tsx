import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, Header, Icon, Input, KeyValue, Loading, Notice, Screen, Section, Stars, Text, useFeedback } from '../../components/ui';
import { dateTime } from '../../domain/format';
import { REVIEW_DISPUTE_REASONS, REVIEW_DISPUTE_STATUS, tagLabel } from '../../domain/reviewTags';
import type { AttachmentInput } from '../../domain/types';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { pickFile } from '../../services/media';
import { useLoad } from '../../state/useLoad';
import { colors, spacing } from '../../theme/tokens';

const OUTCOME: Record<string, string> = {
  kept: 'The review stays as it is.',
  amended: 'The review was edited to remove the part that broke the guidelines.',
  removed: 'The review was removed and no longer counts towards your rating.',
};

/** Dispute a published review you received (route id = booking id). */
export default function ReviewDisputeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fb = useFeedback();
  const { data: b, loading, error, reload } = useLoad(() => backend.getBooking(id), [id], { interval: 8000 });
  const [reason, setReason] = useState<string | null>(null);
  const [explanation, setExplanation] = useState('');
  const [file, setFile] = useState<AttachmentInput | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !b) return <Screen header={<Header title="Review dispute" />}><Loading /></Screen>;
  if (error || !b) return <Screen header={<Header title="Review dispute" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;

  const r = b.review.theirReview;
  const d = b.review.theirReviewDispute;

  if (d) {
    const st = REVIEW_DISPUTE_STATUS[d.status];
    return (
      <Screen header={<Header title="Review dispute" subtitle={b.job.title} />}>
        <View style={{ gap: spacing.sm }}>
          <Badge label={st.label} tone={st.tone} />
          <Text variant="title">{REVIEW_DISPUTE_REASONS.find((x) => x.id === d.reason)?.label ?? 'Review dispute'}</Text>
          <Text variant="caption">{`Submitted ${dateTime(d.createdAt)}`}</Text>
        </View>
        <Card style={{ marginTop: spacing.lg, gap: spacing.sm }}>
          <Text variant="label">Your explanation</Text>
          <Text variant="body">{d.explanation}</Text>
          {d.evidenceUrl ? <Button title="View your evidence" icon="document-attach-outline" variant="ghost" size="sm" onPress={() => Linking.openURL(d.evidenceUrl!).catch(() => {})} /> : null}
        </Card>
        {d.outcome ? (
          <Notice icon={d.outcome === 'kept' ? 'information-circle-outline' : 'checkmark-done-outline'} tone={d.outcome === 'kept' ? 'primary' : 'success'} style={{ marginTop: spacing.lg }}>
            <Text variant="bodyStrong">{OUTCOME[d.outcome]}</Text>
            {d.adminNote ? <Text variant="caption" color={colors.text}>{d.adminNote}</Text> : null}
            {d.simulated ? <Text variant="caption" color={colors.text}>This decision was simulated for the beta because the review came from a demo person.</Text> : null}
          </Notice>
        ) : (
          <Notice icon="hourglass-outline" style={{ marginTop: spacing.lg }}>
            <Text variant="body" color={colors.text}>
              {d.status === 'submitted' ? 'Odd Job will look at your dispute. You’ll get a notification when the status changes.' : 'Odd Job is reviewing your dispute. The review stays visible until a decision is made.'}
            </Text>
          </Notice>
        )}
        <KeyValue label="Status" value={st.label} />
        <Button title="Back to booking" variant="ghost" full style={{ marginTop: spacing.lg }} onPress={() => router.replace(`/booking/${b.id}`)} />
      </Screen>
    );
  }

  if (!r) {
    return (
      <Screen header={<Header title="Review dispute" />}>
        <EmptyState icon="chatbox-ellipses-outline" title="No published review" body="You can dispute a review once it has been published on your profile." />
      </Screen>
    );
  }

  const submit = async () => {
    if (!reason) return fb.toast('Please choose a reason.', { tone: 'error' });
    if (explanation.trim().length < 20) return fb.toast('Please explain in a little more detail (at least 20 characters).', { tone: 'error' });
    const ok = await fb.confirm({ title: 'Submit this dispute?', message: 'Odd Job will check the review against the review guidelines. You can only dispute a review once.', confirmLabel: 'Submit dispute' });
    if (!ok) return;
    setBusy(true);
    try {
      await backend.disputeReview(r.id, { reason, explanation: explanation.trim(), evidence: file });
      fb.toast('Dispute submitted');
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header title="Dispute a review" subtitle={b.job.title} />} footer={<Button title="Submit dispute" size="lg" full loading={busy} onPress={submit} testID="submit-review-dispute" />}>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="label">{`${r.reviewerName}’s review`}</Text>
        <Stars value={r.rating} />
        {r.tags.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {r.tags.map((t) => <Badge key={t} label={tagLabel(r.role, t)} small plain />)}
          </View>
        ) : null}
        {r.body ? <Text variant="body">{r.body}</Text> : null}
      </Card>
      <Notice style={{ marginTop: spacing.lg }}>
        <Text variant="caption" color={colors.text}>
          Disputes are for reviews that break the guidelines — not for removing honest negative feedback. Odd Job can keep, edit or remove the review. Nobody can delete a review just because it’s negative.
        </Text>
      </Notice>
      <Section title="Why are you disputing it?">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {REVIEW_DISPUTE_REASONS.map((x) => <Chip key={x.id} label={x.label} selected={reason === x.id} onPress={() => setReason(x.id)} testID={`rd-reason-${x.id}`} />)}
        </View>
      </Section>
      <View style={{ gap: spacing.lg, marginTop: spacing.lg }}>
        <Input label="Explain what’s wrong" value={explanation} onChangeText={setExplanation} multiline maxLength={1000} counter placeholder="What in the review is inaccurate or inappropriate?" testID="rd-explanation" />
        {file ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="document-attach-outline" size={20} color={colors.primary} />
            <Text style={{ flex: 1 }} numberOfLines={1}>{file.name}</Text>
            <Button title="Remove" variant="ghost" size="sm" onPress={() => setFile(null)} />
          </View>
        ) : (
          <Button title="Add evidence (optional)" icon="attach-outline" variant="outline" onPress={async () => { try { setFile(await pickFile()); } catch (e) { fb.toast(friendlyError(e), { tone: 'error' }); } }} />
        )}
        <Text variant="caption">Evidence could be a screenshot of your messages or photos of the finished work. Please don’t upload ID documents or bank details.</Text>
      </View>
    </Screen>
  );
}
