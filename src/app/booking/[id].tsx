import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BonusStatusLine } from '../../components/BonusInfo';
import { PersonRow } from '../../components/PersonRow';
import { Badge, Button, Card, ErrorState, Header, InfoRow, KeyValue, Loading, Notice, Screen, Section, Stars, Text, useFeedback } from '../../components/ui';
import { countdown, dateTime, euro } from '../../domain/format';
import { scheduleText } from '../../domain/schedule';
import { jobDurationLong } from '../../domain/duration';
import { BOOKING_STATUS_LABEL } from '../../domain/status';
import { REVIEW_DISPUTE_STATUS, SAFETY_CATEGORIES, tagLabel, type ReviewRole } from '../../domain/reviewTags';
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
  const live = b.status === 'confirmed' || b.status === 'in_progress' || b.status === 'completion_requested';
  const started = b.status === 'in_progress' || b.status === 'completion_requested';
  const me = isCustomer ? b.customer.id : b.worker.id;
  const first = other.name.split(' ')[0];
  const remote = b.job.mode === 'remote';
  const iAskedToStart = b.status === 'confirmed' && b.startRequestedBy === me;
  const theyAskedToStart = b.status === 'confirmed' && !!b.startRequestedBy && b.startRequestedBy !== me;
  const showSafety = !remote && (live || b.status === 'disputed');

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
  const start = async () => {
    const ok = await fb.confirm(
      theyAskedToStart
        ? {
            title: remote ? 'Ready to begin?' : 'Confirm you’re both there?',
            message: remote ? `${first} is ready to begin. Confirming starts the job for both of you.` : `${first} says they’re ready. Only confirm once you’re together at the job.`,
            confirmLabel: 'Confirm start',
          }
        : {
            title: 'Start the job?',
            message: remote
              ? `We’ll ask ${first} to confirm they’re ready to begin. The job starts once they confirm.`
              : `Tap this when you’re both at the job. We’ll ask ${first} to confirm, then the job starts.`,
            confirmLabel: 'Start job',
          },
    );
    if (!ok) return;
    setBusy('start');
    try {
      if (theyAskedToStart) {
        await backend.confirmStart(b.id);
        router.push(`/active/${b.id}`);
      } else {
        await backend.requestStart(b.id);
        fb.toast(`Waiting for ${first} to confirm`);
      }
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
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

  const disputeBonus = async () => {
    const reason = await fb.prompt({
      title: 'Dispute the withheld bonus?',
      message: 'Tell us why the bonus should be paid, for example if you asked for completion in time or the delay wasn’t your fault. The bonus stays secured while Odd Job reviews it (simulated).',
      confirmLabel: 'Send dispute',
      cancelLabel: 'Not now',
      input: { label: 'Reason', placeholder: 'At least 10 characters' },
    });
    if (reason) run('bonus', () => backend.disputeBonus(b.id, reason), 'Bonus dispute sent');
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

      {b.status === 'confirmed' ? (
        <Card style={{ marginTop: spacing.lg, gap: spacing.sm }} testID="start-card">
          <Text variant="bodyStrong">{theyAskedToStart ? `${first} is ready to start` : iAskedToStart ? `Waiting for ${first}` : 'Ready when you are'}</Text>
          <Text variant="caption" color={colors.text}>
            {theyAskedToStart
              ? remote ? 'Confirm when you’re ready to begin the work.' : 'Confirm once you’re both at the job.'
              : iAskedToStart
                ? `You asked to start. The job begins when ${first} confirms.`
                : remote ? 'When you’re ready to begin, tap Start job. The other person confirms, then the job is in progress.' : 'When you’re both at the job, one of you taps Start job and the other confirms.'}
          </Text>
          {iAskedToStart ? (
            <Badge label="Start requested" tone="primary" icon="hourglass-outline" small />
          ) : (
            <Button title={theyAskedToStart ? 'Confirm start' : 'Start job'} icon="play-circle-outline" size="lg" full loading={busy === 'start'} onPress={start} testID={theyAskedToStart ? 'confirm-start' : 'start-job'} />
          )}
        </Card>
      ) : null}
      {started ? (
        <Card style={{ marginTop: spacing.lg, gap: spacing.sm }}>
          <Text variant="bodyStrong">{b.status === 'completion_requested' ? 'Completion requested' : 'This job is in progress'}</Text>
          {b.startedAt ? <Text variant="caption">{`Started ${dateTime(b.startedAt)}`}</Text> : null}
          <Button title="Open job screen" icon="open-outline" size="lg" full onPress={() => router.push(`/active/${b.id}`)} testID="open-active" />
        </Card>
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
              <KeyValue label={b.bonusCents ? 'Job payment (guaranteed)' : 'Job payment'} value={euro(b.amountCents)} />
              {b.bonusCents ? <KeyValue label="ASAP bonus (conditional)" value={euro(b.bonusCents)} /> : null}
              <KeyValue label="Booking fee" value={euro(b.feeCents)} muted />
              <KeyValue label="Total paid (simulated)" value={euro(b.totalCents)} strong />
            </>
          ) : (
            <>
              <KeyValue label={b.bonusCents ? 'Your payment (guaranteed)' : 'Your payment'} value={euro(b.amountCents)} strong />
              {b.bonusCents ? <KeyValue label="ASAP bonus (conditional)" value={`+${euro(b.bonusCents)}`} /> : null}
            </>
          )}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.sm }} />
          <PaymentLine b={b} isCustomer={isCustomer} />
          {b.bonusCents ? (
            <>
              <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.sm }} />
              <BonusStatusLine b={b} isCustomer={isCustomer} now={now} onDispute={disputeBonus} />
            </>
          ) : null}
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
                {b.review.myReview?.tags.length ? <TagRow role={isCustomer ? 'customer_to_worker' : 'worker_to_customer'} tags={b.review.myReview.tags} /> : null}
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
                {b.review.theirReview.tags.length ? <TagRow role={b.review.theirReview.role} tags={b.review.theirReview.tags} /> : null}
                {b.review.theirReview.body ? <Text variant="body">{b.review.theirReview.body}</Text> : null}
                {b.review.theirReview.amended ? <Text variant="caption">Edited after a review dispute</Text> : null}
                {b.review.theirReviewDispute ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
                    <Badge label={`Dispute: ${REVIEW_DISPUTE_STATUS[b.review.theirReviewDispute.status].label}`} tone={REVIEW_DISPUTE_STATUS[b.review.theirReviewDispute.status].tone} small />
                    <Button title="View dispute" variant="ghost" size="sm" onPress={() => router.push(`/review-dispute/${b.id}`)} testID="view-review-dispute" />
                  </View>
                ) : (
                  <Button title="Dispute this review" icon="flag-outline" variant="ghost" size="sm" onPress={() => router.push(`/review-dispute/${b.id}`)} testID="dispute-review" />
                )}
              </>
            ) : b.review.theirReviewDispute?.outcome === 'removed' ? (
              <Text variant="caption">This review was removed after your dispute.</Text>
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

      {b.mySafetyReports.length ? (
        <Section title="Your safety reports">
          <Card style={{ gap: spacing.sm }}>
            {b.mySafetyReports.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Badge label={r.status === 'open' ? 'Open' : 'Closed'} tone={r.status === 'open' ? 'warning' : 'muted'} small />
                <Text variant="caption" style={{ flex: 1 }}>{`${SAFETY_CATEGORIES.find((c) => c.id === r.category)?.label ?? 'Safety concern'} · ${dateTime(r.createdAt)}`}</Text>
              </View>
            ))}
            <Text variant="caption">Reports are read by the Odd Job beta team. They don’t alert the police or emergency services — in an emergency call 112.</Text>
          </Card>
        </Section>
      ) : null}

      <Section title="Actions">
        <View style={{ gap: spacing.sm }}>
          {isCustomer && started ? <Button title="Job complete" icon="checkmark-circle-outline" size="lg" full loading={busy === 'complete'} onPress={complete} testID="job-complete" /> : null}
          {!isCustomer && b.status === 'in_progress' ? <Button title="Request completion" icon="flag-outline" size="lg" full onPress={() => router.push(`/request-completion/${b.id}`)} testID="request-completion" /> : null}
          {live ? <Button title="Raise a dispute" icon="alert-circle-outline" variant="outline" full onPress={() => router.push(`/dispute/${b.id}`)} testID="raise-dispute" /> : null}
          {showSafety ? <Button title="Safety" icon="shield-outline" variant="outline" full onPress={() => router.push(`/safety/${b.id}`)} testID="open-safety" /> : null}
          {b.status === 'confirmed' ? <Button title="Cancel booking" variant="danger" full loading={busy === 'cancel'} onPress={cancel} testID="cancel-booking" /> : null}
          {!live ? <Button title="View job listing" variant="ghost" onPress={() => router.push(`/job/${b.jobId}`)} /> : null}
        </View>
      </Section>

      {settings.betaToolsEnabled && (b.status === 'completion_requested' || (b.status === 'completed' && !b.review.windowClosed) || ((b.status === 'confirmed' || b.status === 'in_progress') && isCustomer && b.worker.isDemo)) ? (
        <Section title="Beta testing tools">
          <Card style={{ gap: spacing.sm, borderStyle: 'dashed' }}>
            <Text variant="caption">These shortcuts exist only in the beta so you can test time-based rules without waiting.</Text>
            {(b.status === 'confirmed' || b.status === 'in_progress') && isCustomer && b.worker.isDemo ? (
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

function TagRow({ role, tags }: { role: ReviewRole; tags: string[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {tags.map((t) => <Badge key={t} label={tagLabel(role, t)} small plain />)}
    </View>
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
