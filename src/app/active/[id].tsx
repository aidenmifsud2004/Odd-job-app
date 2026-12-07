import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BonusStatusLine } from '../../components/BonusInfo';
import { PersonRow } from '../../components/PersonRow';
import { Badge, Button, Card, ErrorState, Header, Icon, InfoRow, Loading, Notice, Screen, Text, useFeedback } from '../../components/ui';
import { jobDurationLong } from '../../domain/duration';
import { countdown, dateTime, elapsedWords, euro, stopwatch, time24 } from '../../domain/format';
import { BOOKING_STATUS_LABEL } from '../../domain/status';
import { useNow } from '../../hooks/useNow';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useLoad } from '../../state/useLoad';
import { colors, fs, spacing } from '../../theme/tokens';

/**
 * The on-job screen: opened when both people confirm the start, and reachable
 * any time from the booking or the "Job in progress" banner.
 */
export default function ActiveJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fb = useFeedback();
  const now = useNow(1000);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: b, loading, error, reload } = useLoad(() => backend.getBooking(id), [id], { interval: 5000 });

  if (loading && !b) return <Screen header={<Header title="Job in progress" />}><Loading /></Screen>;
  if (error || !b) return <Screen header={<Header title="Job in progress" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;

  const isCustomer = b.viewerRole === 'customer';
  const other = isCustomer ? b.worker : b.customer;
  const first = other.name.split(' ')[0];
  const st = BOOKING_STATUS_LABEL[b.status];
  const multiDay = !!b.job.endAt;
  const running = b.status === 'in_progress' || b.status === 'completion_requested';

  const run = async (key: string, fn: () => Promise<unknown>, msg: string, after?: () => void) => {
    setBusy(key);
    try {
      await fn();
      fb.toast(msg);
      if (after) after();
      else reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  if (!running) {
    return (
      <Screen header={<Header title="Job" subtitle={b.job.title} />}>
        <Badge label={st.label} tone={st.tone} />
        <Text variant="title" style={{ marginTop: spacing.sm }}>{b.job.title}</Text>
        <Notice style={{ marginTop: spacing.lg }}>
          <Text variant="body" color={colors.text}>
            {b.status === 'confirmed'
              ? 'This job hasn’t started yet. Open the booking and tap “Start job” when you’re ready; the other person confirms.'
              : b.status === 'completed'
                ? 'This job is complete.'
                : 'This job isn’t in progress.'}
          </Text>
        </Notice>
        <Button title="Open booking" icon="document-text-outline" full style={{ marginTop: spacing.lg }} onPress={() => router.replace(`/booking/${b.id}`)} testID="active-open-booking" />
      </Screen>
    );
  }

  const startedMs = b.startedAt ? now.getTime() - Date.parse(b.startedAt) : 0;
  const sessionMs = b.sessionStartedAt ? now.getTime() - Date.parse(b.sessionStartedAt) : null;
  const clockMs = multiDay ? sessionMs ?? 0 : startedMs;
  const paused = multiDay && !b.sessionStartedAt;
  const waiting = b.status === 'completion_requested';

  const onComplete = async () => {
    if (isCustomer) {
      const ok = await fb.confirm({
        title: 'Is the job done to your satisfaction?',
        message: `Confirming releases ${euro(b.amountCents)}${b.bonusStatus === 'earned' || b.bonusStatus === 'pending' ? ` plus the ${euro(b.bonusCents)} ASAP bonus` : ''} to ${b.worker.name} (simulated). This can’t be undone.`,
        confirmLabel: 'Yes, job complete',
      });
      if (ok) run('complete', () => backend.completeJob(b.id), 'Job complete — payment released', () => router.replace(`/booking/${b.id}`));
    } else {
      if (multiDay) {
        const ok = await fb.confirm({
          title: 'Is the whole job finished?',
          message: 'Only request completion once all the days of work are done. To stop for today, use “End today’s session” instead.',
          confirmLabel: 'Yes, it’s all done',
        });
        if (!ok) return;
      }
      router.push(`/request-completion/${b.id}`);
    }
  };

  const bigLabel = waiting ? (isCustomer ? 'Confirm complete' : 'Waiting for confirmation') : isCustomer ? 'Job complete' : 'Complete job';
  const bigDisabled = waiting && !isCustomer;

  return (
    <Screen header={<Header title="Job in progress" subtitle={b.job.title} />}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' }}>
        <Badge label={paused ? 'Paused for today' : st.label} tone={paused ? 'muted' : st.tone} />
        {multiDay ? <Badge label={`Day ${b.sessionsCompleted + (b.sessionStartedAt ? 1 : 0) || 1}`} tone="neutral" icon="calendar-outline" /> : null}
        {b.job.mode === 'remote' ? <Badge label="Remote" tone="neutral" icon="laptop-outline" /> : null}
        {other.isDemo ? <Badge label="Demo" tone="muted" /> : null}
      </View>
      <Text variant="title" style={{ marginTop: spacing.sm }}>{b.job.title}</Text>

      <View style={styles.clock} accessible accessibilityLabel={paused ? 'Paused until the next day of work' : `${multiDay ? 'Today’s session' : 'Time since start'}: ${elapsedWords(clockMs)}`}>
        <Text variant="caption">{paused ? 'Paused' : multiDay ? 'Today’s session' : 'Time since start'}</Text>
        <Text style={styles.clockText} testID="active-elapsed">{paused ? '—' : stopwatch(clockMs)}</Text>
        {b.startedAt ? <Text variant="caption">{`Started ${dateTime(b.startedAt)}`}</Text> : null}
      </View>

      {b.bonusCents && b.bonusStatus !== 'none' ? (
        <Card style={{ marginBottom: spacing.lg, gap: spacing.xs }} testID="active-bonus">
          {b.bonusStatus === 'pending' && b.bonusDeadline && Date.parse(b.bonusDeadline) > now.getTime() ? (
            <View
              style={{ gap: spacing.xs }}
              accessible
              accessibilityLabel={`ASAP bonus of ${euro(b.bonusCents)}: ${elapsedWords(Date.parse(b.bonusDeadline) - now.getTime())} left. ${isCustomer ? `Paid if ${first} requests completion by` : 'Request completion by'} ${time24(b.bonusDeadline)}.`}
            >
              <Text variant="caption">{`ASAP bonus · ${euro(b.bonusCents)}`}</Text>
              <Text variant="heading" testID="active-bonus-left">{`${stopwatch(Date.parse(b.bonusDeadline) - now.getTime())} left`}</Text>
              <Text variant="caption" color={colors.text}>
                {isCustomer
                  ? `Paid if ${first} requests completion by ${time24(b.bonusDeadline)}. Your confirmation time doesn’t affect it.`
                  : `Request completion by ${time24(b.bonusDeadline)} to earn it. Only the time you send the completion request counts — not when the customer confirms.`}
              </Text>
            </View>
          ) : (
            <BonusStatusLine b={b} isCustomer={isCustomer} now={now} />
          )}
        </Card>
      ) : null}

      {waiting && b.autoReleaseAt ? (
        <Notice tone="warning" icon="timer-outline" style={{ marginBottom: spacing.lg }}>
          <Text variant="bodyStrong">{`Payment releases automatically in ${countdown(b.autoReleaseAt, now)}`}</Text>
          <Text variant="caption" color={colors.text}>
            {isCustomer ? `${first} says the job is done. Confirm, or raise a dispute from the booking if something isn’t right.` : `You asked ${first} to confirm. They can confirm sooner or raise a dispute.`}
          </Text>
        </Notice>
      ) : null}

      <View style={{ alignItems: 'center', marginBottom: spacing.xl }}>
        <Pressable
          onPress={onComplete}
          disabled={bigDisabled || busy === 'complete'}
          accessibilityRole="button"
          accessibilityLabel={bigLabel}
          accessibilityState={{ disabled: bigDisabled, busy: busy === 'complete' }}
          testID="active-complete"
          style={({ pressed }) => [styles.big, bigDisabled && styles.bigDisabled, pressed && { opacity: 0.85 }]}
        >
          <Icon name={bigDisabled ? 'hourglass-outline' : 'checkmark-circle-outline'} size={40} color={bigDisabled ? colors.primaryDark : colors.onPrimary} />
          <Text style={[styles.bigText, bigDisabled && { color: colors.primaryDark }]} align="center">{busy === 'complete' ? 'Please wait…' : bigLabel}</Text>
        </Pressable>
        <Text variant="caption" align="center" style={{ marginTop: spacing.sm, maxWidth: 320 }}>
          {isCustomer ? 'Confirm when you’re happy the work is done. Payment is then released (simulated).' : `When the work is done, ask ${first} to confirm. Payment is released when they confirm, or automatically after 48 hours.`}
        </Text>
      </View>

      {multiDay && b.status === 'in_progress' ? (
        <Card style={{ gap: spacing.sm, marginBottom: spacing.lg }}>
          <Text variant="bodyStrong">Multi-day job</Text>
          <Text variant="caption" color={colors.text}>{`${b.sessionsCompleted} ${b.sessionsCompleted === 1 ? 'day' : 'days'} finished. Ending a day doesn’t complete the job or release payment.`}</Text>
          {b.sessionStartedAt ? (
            <Button title="End today’s session" icon="moon-outline" variant="outline" full loading={busy === 'end'} onPress={() => run('end', () => backend.endSession(b.id), 'Day finished — see you next time')} testID="end-session" />
          ) : (
            <Button title="Start next day" icon="sunny-outline" variant="outline" full loading={busy === 'resume'} onPress={() => run('resume', () => backend.resumeSession(b.id), 'New day started')} testID="resume-session" />
          )}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {b.conversationId ? <Button title="Contact" icon="chatbubble-ellipses-outline" variant="secondary" style={{ flex: 1 }} onPress={() => router.push(`/chat/${b.conversationId}`)} testID="active-contact" /> : null}
        <Button title="Safety" icon="shield-outline" variant="outline" style={{ flex: 1 }} onPress={() => router.push(`/safety/${b.id}`)} testID="active-safety" />
      </View>

      <Card style={{ marginTop: spacing.lg, gap: spacing.md }}>
        <PersonRow person={other} role={isCustomer ? 'worker' : 'customer'} onPress={() => router.push(`/user/${other.id}`)} />
      </Card>
      <Card style={{ marginTop: spacing.md, paddingVertical: spacing.xs }}>
        <InfoRow icon="cash-outline" label={isCustomer ? 'Agreed payment (secured, simulated)' : 'Your payment (secured, simulated)'} value={euro(b.amountCents)} />
        <InfoRow icon="time-outline" label="Estimated duration" value={jobDurationLong(b.job)} />
        {b.job.mode === 'remote' ? <InfoRow icon="laptop-outline" label="Where" value="Remote" last /> : <InfoRow icon="home-outline" label="Address" value={b.address ?? b.job.locality ?? ''} last />}
      </Card>
      <Button title="Booking details" variant="ghost" full style={{ marginTop: spacing.md }} onPress={() => router.push(`/booking/${b.id}`)} testID="active-booking" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  clock: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.xxs },
  clockText: { fontSize: fs(44), lineHeight: fs(54), fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  big: {
    width: 188,
    minHeight: 188,
    borderRadius: 999,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.xs,
  },
  bigDisabled: { backgroundColor: colors.primarySoft, borderWidth: 2, borderColor: colors.primary, borderStyle: 'dashed' },
  bigText: { color: colors.onPrimary, fontSize: fs(19), fontWeight: '700' },
});
