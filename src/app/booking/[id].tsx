import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PersonRow } from '../../components/PersonRow';
import { Badge, Button, Card, ErrorState, Header, InfoRow, KeyValue, Loading, Notice, Screen, Section, Stars, Text, useFeedback } from '../../components/ui';
import { countdown, dateTime, euro } from '../../domain/format';
import { scheduleText } from '../../domain/schedule';
import { jobDurationLong } from '../../domain/duration';
import { BOOKING_STATUS_LABEL } from '../../domain/status';
import { useNow } from '../../hooks/useNow';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { simulateCompletionRequest } from '../../services/demo/simulator';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, spacing } from '../../theme/tokens';

export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useApp();
  const fb = useFeedback();
  const now = useNow(15000);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: b, loading, error, reload } = useLoad(() => backend.getBooking(id), [id], { interval: 4000 });

  if (loading && !b) return <Screen header={<Header title="Booking" />}><Loading /></Screen>;
  if (error || !b) return <Screen header={<Header title="Booking" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;

  const isCustomer = b.viewerRole === 'customer';
  const other = isCustomer ? b.worker : b.customer;
  const st = BOOKING_STATUS_LABEL[b.status];
  const live = b.status === 'confirmed' || b.status === 'completion_requested';

  const run = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try {
      await fn();
      fb.toast(msg);
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const complete = async () => {
    const ok = await fb.confirm({
      title: 'Is the job done to your satisfaction?',
      message: `Confirming releases ${euro(b.amountCents)} to ${b.worker.name} (simulated). This can’t be undone.`,
      confirmLabel: 'Yes, job complete',
    });
    if (ok) run('complete', () => backend.completeJob(b.id), 'Job complete — payment released');
  };
  const cancel = async () => {
    const reason = await fb.prompt({
      title: 'Cancel this booking?',
      message: isCustomer ? 'You’ll receive a full simulated refund. The worker will be notified.' : 'The customer will receive a full simulated refund and be notified.',
      confirmLabel: 'Cancel booking',
      cancelLabel: 'Keep booking',
      destructive: true,
      input: { label: 'Reason', placeholder: 'Let them know why' },
    });
    if (reason) run('cancel', () => backend.cancelBooking(b.id, reason), 'Booking cancelled');
  };

  return (
    <Screen header={<Header title="Booking" subtitle={b.job.title} />}>
      <View style={{ gap: spacing.sm }}>
        <Badge label={st.label} tone={st.tone} />
        <Text variant="title">{b.job.title}</Text>
      </View>

      {b.status === 'completion_requested' && b.autoReleaseAt ? (
        <Notice tone="warning" icon="timer-outline" style={{ marginTop: spacing.lg }}>
          <Text variant="bodyStrong">{`Payment releases automatically in ${countdown(b.autoReleaseAt, now)}`}</Text>
          <Text variant="caption" color={colors.text}>
            {isCustomer ? `${b.worker.name} has asked you to confirm the job is complete. Confirm now, or raise a dispute if something isn’t right.` : 'You requested completion. The customer can confirm sooner or raise a dispute.'}
          </Text>
        </Notice>
      ) : null}
      {b.status === 'disputed' && b.dispute ? (
        <Notice tone="danger" icon="alert-circle-outline" style={{ marginTop: spacing.lg }}>
          <Text variant="bodyStrong">{`Dispute: ${b.dispute.reason}`}</Text>
          <Text variant="caption" color={colors.text}>Payment release is paused while Odd Job reviews it. We’ll notify you both when it’s resolved.</Text>
        </Notice>
      ) : null}
      {b.dispute?.status === 'resolved' ? (
        <Notice icon="checkmark-done-outline" style={{ marginTop: spacing.lg }}>
          <Text variant="bodyStrong">{`Dispute resolved: ${b.dispute.resolution === 'refund' ? 'refund to customer' : b.dispute.resolution === 'release' ? 'payment released to worker' : 'settlement'}`}</Text>
          {b.dispute.resolutionNote ? <Text variant="caption" color={colors.text}>{b.dispute.resolutionNote}</Text> : null}
        </Notice>
      ) : null}

      <Card style={{ marginTop: spacing.lg, gap: spacing.md }}>
        <PersonRow person={other} role={isCustomer ? 'worker' : 'customer'} onPress={() => router.push(`/user/${other.id}`)} />
        {b.conversationId ? <Button title={b.status === 'cancelled' ? 'View messages' : `Message ${other.name.split(' ')[0]}`} icon="chatbubble-ellipses-outline" variant="secondary" onPress={() => router.push(`/chat/${b.conversationId}`)} testID="open-chat" /> : null}
      </Card>

      <Card style={{ marginTop: spacing.lg, paddingVertical: spacing.xs }}>
        <InfoRow icon="calendar-outline" label="When" value={scheduleText(b.job)} />
        <InfoRow icon="time-outline" label="Estimated duration" value={jobDurationLong(b.job)} />
        {b.job.scheduleNotes ? <InfoRow icon="list-outline" label="Scheduling requirements" value={b.job.scheduleNotes} /> : null}
        {b.job.mode === 'remote' ? (
          <InfoRow icon="laptop-outline" label="Where" value="Remote" last />
        ) : (
          <InfoRow icon="home-outline" label="Address" value={b.address ?? (b.status === 'cancelled' ? 'Hidden — booking cancelled' : b.job.locality ?? '')} last />
        )}
      </Card>

      <Section title="Payment">
        <Card style={{ gap: 2 }}>
          {isCustomer ? (
            <>
              <KeyValue label="Job payment" value={euro(b.amountCents)} />
              <KeyValue label="Booking fee" value={euro(b.feeCents)} muted />
              <KeyValue label="Total paid (simulated)" value={euro(b.totalCents)} strong />
            </>
          ) : (
            <KeyValue label="Your payment" value={euro(b.amountCents)} strong />
          )}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.sm }} />
          <PaymentLine b={b} isCustomer={isCustomer} />
          <Text variant="caption" style={{ marginTop: spacing.xs }}>{`Booked ${dateTime(b.createdAt)}`}</Text>
        </Card>
      </Section>

      {b.status === 'completed' ? (
        <Section title="Reviews">
          <Card style={{ gap: spacing.sm }}>
            {b.review.submitted ? (
              <>
                <Text variant="bodyStrong">Your review</Text>
                {b.review.myReview ? <Stars value={b.review.myReview.rating} /> : null}
                {b.review.myReview?.body ? <Text variant="body">{b.review.myReview.body}</Text> : null}
              </>
            ) : b.review.canReview ? (
              <>
                <Text variant="body">{`How was ${isCustomer ? 'working with' : 'your job for'} ${other.name.split(' ')[0]}?`}</Text>
                <Button title="Leave a review" icon="star-outline" onPress={() => router.push(`/review/${b.id}`)} testID="leave-review" />
              </>
            ) : (
              <Text variant="caption">The review window for this job has closed.</Text>
            )}
            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.xs }} />
            <Text variant="bodyStrong">{`${other.name.split(' ')[0]}’s review of you`}</Text>
            {b.review.theirReview ? (
              <>
                <Stars value={b.review.theirReview.rating} />
                {b.review.theirReview.body ? <Text variant="body">{b.review.theirReview.body}</Text> : null}
              </>
            ) : (
              <Text variant="caption">
                {b.review.windowClosed
                  ? 'No review was left.'
                  : b.review.theirSubmitted
                    ? 'Submitted — you’ll see it once you’ve left yours, or when the 7-day review window ends.'
                    : 'Not submitted yet. Reviews stay hidden until both of you have reviewed, or 7 days pass.'}
              </Text>
            )}
          </Card>
        </Section>
      ) : null}

      <Section title="Actions">
        <View style={{ gap: spacing.sm }}>
          {isCustomer && live ? <Button title="Job complete" icon="checkmark-circle-outline" size="lg" full loading={busy === 'complete'} onPress={complete} testID="job-complete" /> : null}
          {!isCustomer && b.status === 'confirmed' ? <Button title="Request completion" icon="flag-outline" size="lg" full onPress={() => router.push(`/request-completion/${b.id}`)} testID="request-completion" /> : null}
          {live ? <Button title="Raise a dispute" icon="alert-circle-outline" variant="outline" full onPress={() => router.push(`/dispute/${b.id}`)} testID="raise-dispute" /> : null}
          {live ? <Button title="Cancel booking" variant="danger" full loading={busy === 'cancel'} onPress={cancel} testID="cancel-booking" /> : null}
          {!live ? <Button title="View job listing" variant="ghost" onPress={() => router.push(`/job/${b.jobId}`)} /> : null}
        </View>
      </Section>

      {settings.betaToolsEnabled && (b.status === 'completion_requested' || (b.status === 'completed' && !b.review.windowClosed) || (b.status === 'confirmed' && isCustomer && b.worker.isDemo)) ? (
        <Section title="Beta testing tools">
          <Card style={{ gap: spacing.sm, borderStyle: 'dashed' }}>
            <Text variant="caption">These shortcuts exist only in the beta so you can test time-based rules without waiting.</Text>
            {b.status === 'confirmed' && isCustomer && b.worker.isDemo ? (
              <Button title="Simulate a completion request" variant="outline" size="sm" loading={busy === 'sim'} onPress={() => run('sim', () => simulateCompletionRequest(backend, b.id), 'Completion requested by the demo worker')} />
            ) : null}
            {b.status === 'completion_requested' ? (
              <Button title="Skip the 48-hour countdown" variant="outline" size="sm" icon="play-forward-outline" loading={busy === 'skip48'} onPress={() => run('skip48', () => backend.devAdvanceCompletion(b.id), '48 hours skipped')} testID="skip-48h" />
            ) : null}
            {b.status === 'completed' && !b.review.windowClosed ? (
              <Button title="Skip the 7-day review window" variant="outline" size="sm" icon="play-forward-outline" loading={busy === 'skip7'} onPress={() => run('skip7', () => backend.devAdvanceReviews(b.id), 'Review window closed')} testID="skip-7d" />
            ) : null}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

function PaymentLine({ b, isCustomer }: { b: NonNullable<Awaited<ReturnType<typeof backend.getBooking>>>; isCustomer: boolean }) {
  const p = b.payout;
  if (!p) return null;
  const map: Record<string, { label: string; tone: 'success' | 'warning' | 'muted' | 'primary' }> = {
    pending: { label: isCustomer ? 'Secured — released when the job is complete' : 'Secured — paid to you when the job is complete', tone: 'primary' },
    released: { label: isCustomer ? `Released to the worker` : `${euro(p.releasedCents)} paid to you`, tone: 'success' },
    refunded: { label: isCustomer ? `Refunded to you (${euro(b.totalCents)})` : 'Refunded to the customer', tone: 'muted' },
    split: { label: `Settled: ${euro(p.releasedCents)} to worker, ${euro(p.refundedCents)} refunded`, tone: 'warning' },
  };
  const m = map[p.status];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Badge label={p.status === 'pending' ? 'Payment secured' : p.status === 'released' ? 'Released' : p.status === 'refunded' ? 'Refunded' : 'Settled'} tone={m.tone} small />
      <Text variant="caption" style={{ flex: 1 }}>{m.label}</Text>
    </View>
  );
}
