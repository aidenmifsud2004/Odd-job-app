import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BonusInfo } from '../../components/BonusInfo';
import { Button, Card, ErrorState, Header, Icon, Input, KeyValue, Loading, Notice, Screen, Text, useFeedback } from '../../components/ui';
import { euro } from '../../domain/format';
import { jobDurationLong } from '../../domain/duration';
import { scheduleText } from '../../domain/schedule';
import { parseEuroInput, validateJobAmount } from '../../domain/pricing';
import { backend } from '../../services/backend';
import { conflictMessage } from '../../services/conflicts';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, radius, spacing } from '../../theme/tokens';

export default function ApplyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useApp();
  const fb = useFeedback();
  const { data: job, loading, error, reload } = useLoad(() => backend.getJob(id), [id], { live: false });
  const [choice, setChoice] = useState<'advertised' | 'offer'>('advertised');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<{ amount?: string | null; message?: string | null }>({});
  const [busy, setBusy] = useState(false);

  if (loading && !job) return <Screen header={<Header title="Apply" />}><Loading /></Screen>;
  if (error || !job) return <Screen header={<Header title="Apply" />}><ErrorState message={error ?? 'Job not found'} onRetry={reload} /></Screen>;

  const negotiable = job.pricing === 'negotiable';
  const submit = async () => {
    let cents: number | null = null;
    let msg: string | null = null;
    if (negotiable && choice === 'offer') {
      cents = parseEuroInput(amount);
      const e: typeof errors = {};
      e.amount = validateJobAmount(cents, settings);
      if (!e.amount && cents === job.priceCents) e.amount = 'That’s the advertised amount — choose “Apply for the advertised payment” instead.';
      if (message.trim().length < 5) e.message = 'Please explain your offer in a sentence.';
      setErrors(e);
      if (e.amount || e.message) return;
      msg = message.trim();
    }
    setBusy(true);
    const clash = await conflictMessage(job);
    if (clash && !(await fb.confirm({ title: 'Scheduling overlap', message: clash, confirmLabel: 'Apply anyway' }))) {
      setBusy(false);
      return;
    }
    try {
      await backend.applyToJob({ jobId: job.id, amountCents: cents, message: msg, termsVersion: job.termsVersion });
      fb.toast(cents ? 'Offer sent' : 'Application sent');
      router.back();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
      if ((e as { code?: string }).code === 'terms_changed') reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={<Header title={negotiable ? 'Apply or make an offer' : 'Confirm your application'} />}
      footer={
        <Button
          title={negotiable && choice === 'offer' ? 'Send offer' : `Apply for ${euro(job.priceCents)}`}
          size="lg"
          full
          loading={busy}
          onPress={submit}
          testID="apply-submit"
        />
      }
    >
      <Card style={{ gap: spacing.xs }}>
        <Text variant="subheading">{job.title}</Text>
        <KeyValue label={job.endAt ? 'Advertised total (whole job)' : 'Advertised payment'} value={euro(job.priceCents)} strong />
        <KeyValue label="Pricing" value={negotiable ? 'Negotiable' : 'Fixed price'} muted />
        <KeyValue label="Estimated duration" value={jobDurationLong(job)} muted />
        {job.endAt ? <KeyValue label="Dates" value={scheduleText(job)} muted /> : null}
      </Card>
      {job.bonusCents && job.bonusWindowMinutes ? <BonusInfo priceCents={job.priceCents} bonusCents={job.bonusCents} windowMinutes={job.bonusWindowMinutes} viewer="worker" style={{ marginTop: spacing.lg }} /> : null}

      {negotiable ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.xl }}>
          <ApplyOption active={choice === 'advertised'} onPress={() => setChoice('advertised')} value="advertised" title={`Apply for the advertised ${euro(job.priceCents)}`} body="Quickest option — no message needed." />
          <ApplyOption active={choice === 'offer'} onPress={() => setChoice('offer')} value="offer" title="Make an alternative offer" body="Propose a different amount with a short explanation." />
          {choice === 'offer' ? (
            <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
              <Input label="Your offer" prefix="€" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} placeholder={(job.priceCents / 100).toFixed(0)} error={errors.amount} testID="offer-amount" />
              <Input
                label="Why this amount?"
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={300}
                counter
                placeholder="e.g. I can bring my own tools and complete the whole assembly."
                error={errors.message}
                testID="offer-message"
              />
            </View>
          ) : null}
        </View>
      ) : (
        <Notice style={{ marginTop: spacing.xl }} icon="pricetag-outline">
          This is a fixed-price job, so you apply for the advertised amount. No message needed.
        </Notice>
      )}

      <Notice style={{ marginTop: spacing.xl }} icon="lock-closed-outline">
        Your application and any offer are private between you and the customer. Messaging opens once you’re booked and payment is secured.
      </Notice>
    </Screen>
  );
}

function ApplyOption({ value, title, body, active, onPress }: { value: 'advertised' | 'offer'; title: string; body: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.option, active && styles.optionActive]} accessibilityRole="radio" accessibilityState={{ checked: active }} testID={`apply-option-${value}`}>
      <Icon name={active ? 'radio-button-on' : 'radio-button-off'} size={22} color={active ? colors.primary : colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption">{body}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.selectedSurface },
});
