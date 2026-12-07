import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PersonRow } from '../../components/PersonRow';
import { Button, Card, ErrorState, Header, Icon, KeyValue, Loading, Notice, Screen, Text, useFeedback } from '../../components/ui';
import { bonusWindowText } from '../../domain/bonus';
import { bookingFeeCents } from '../../domain/pricing';
import { euro } from '../../domain/format';
import type { ApplicationDetails, Payment } from '../../domain/types';
import { backend } from '../../services/backend';
import { conflictMessage } from '../../services/conflicts';
import { uuid } from '../../services/backend/local/engine';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { colors, radius, spacing } from '../../theme/tokens';

export default function Checkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useApp();
  const fb = useFeedback();
  const key = useRef(uuid());
  const [app, setApp] = useState<ApplicationDetails | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [result, setResult] = useState<{ status: 'succeeded' | 'failed'; bookingId: string | null } | null>(null);

  const start = async () => {
    try {
      const a = await backend.getApplication(id);
      setError(null);
      setApp(a);
      setPayment(await backend.startCheckout(id, key.current));
    } catch (e) {
      setError(friendlyError(e));
    }
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data load; state is set after the request resolves
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const pay = async () => {
    if (!payment || !app) return;
    const clash = await conflictMessage(app.job);
    if (clash && !(await fb.confirm({ title: 'Scheduling overlap', message: clash, confirmLabel: 'Continue' }))) return;
    const ok = await fb.confirm({
      title: `Confirm payment of ${euro(payment.totalCents)}?`,
      message: 'This is a simulated beta payment — no real money will be charged.',
      confirmLabel: 'Confirm payment',
    });
    if (!ok) return;
    setPaying(true);
    try {
      const r = await backend.confirmPayment(payment.id, simulateFailure ? 'fail' : 'succeed');
      if (r.status === 'succeeded') {
        // Replace checkout with the confirmation so Back can't return to a paid checkout.
        router.replace({ pathname: '/done', params: { kind: 'booked', id: r.bookingId ?? '', name: app.worker.name, title: app.job.title } });
        return;
      }
      setResult(r);
    } catch (e) {
      setResult({ status: 'failed', bookingId: null });
      setError(friendlyError(e));
    } finally {
      setPaying(false);
    }
  };

  const retry = async () => {
    key.current = uuid();
    setResult(null);
    setPayment(null);
    setSimulateFailure(false);
    await start();
  };

  if (error && !payment) return <Screen header={<Header title="Checkout" />}><ErrorState message={error} onRetry={start} /></Screen>;
  if (!payment || !app) return <Screen header={<Header title="Checkout" />}><Loading label="Preparing checkout…" /></Screen>;

  return (
    <Screen
      header={<Header title="Checkout" subtitle="Simulated beta payment" />}
      footer={
        result?.status === 'failed' ? (
          <Button title="Try again" size="lg" full onPress={retry} />
        ) : (
          <Button title={`Confirm payment · ${euro(payment.totalCents)}`} icon="lock-closed-outline" size="lg" full loading={paying} onPress={pay} testID="confirm-payment" />
        )
      }
    >
      {result?.status === 'failed' ? (
        <Notice tone="danger" icon="close-circle-outline" style={{ marginBottom: spacing.lg }}>
          <Text variant="bodyStrong">Payment failed</Text>
          <Text variant="caption" color={colors.text}>{error ?? 'The simulated payment was declined. You have not been charged and the job is still open.'}</Text>
        </Notice>
      ) : null}
      <Card style={{ gap: spacing.md }}>
        <Text variant="label">Job</Text>
        <Text variant="subheading">{app.job.title}</Text>
        <View style={{ height: 1, backgroundColor: colors.border }} />
        <Text variant="label">Selected worker</Text>
        <PersonRow person={app.worker} role="worker" size={40} />
      </Card>

      <Card style={{ marginTop: spacing.lg, gap: 2 }}>
        <KeyValue label="Agreed job payment (guaranteed)" value={euro(payment.amountCents)} />
        {payment.bonusCents ? (
          <KeyValue label={`ASAP bonus — only if completed within ${app.job.bonusWindowMinutes ? bonusWindowText(app.job.bonusWindowMinutes) : 'the time limit'}`} value={euro(payment.bonusCents)} />
        ) : null}
        <KeyValue label={`Odd Job booking fee (${settings.bookingFeeBps / 100}%, min ${euro(settings.minBookingFeeCents)})`} value={euro(payment.feeCents)} muted />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.sm }} />
        <KeyValue label={payment.bonusCents ? 'Total secured now' : 'Total'} value={euro(payment.totalCents)} strong />
        <Text variant="caption" style={{ marginTop: spacing.sm }}>
          {payment.bonusCents
            ? `${app.worker.name.split(' ')[0]} receives ${euro(payment.amountCents)}, plus ${euro(payment.bonusCents)} if the bonus is earned. If it isn’t, ${euro(payment.bonusCents + payment.feeCents - bookingFeeCents(payment.amountCents, settings))} (the bonus and its share of the fee) is refunded to you (simulated).`
            : `${app.worker.name.split(' ')[0]} receives ${euro(payment.amountCents)}. Odd Job receives the ${euro(payment.feeCents)} booking fee.`}
        </Text>
      </Card>

      <Card style={{ marginTop: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={styles.cardIcon}><Icon name="card-outline" size={20} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Beta test card</Text>
          <Text variant="caption">Simulated — no card details needed</Text>
        </View>
      </Card>

      <Notice style={{ marginTop: spacing.lg }} icon="shield-checkmark-outline">
        How payment protection works: your payment is secured when you book. It’s released to the worker only when you confirm the job is complete — or automatically 48 hours after they request completion, unless you raise a dispute. During the beta this is all simulated and is not a regulated escrow service.
      </Notice>

      {settings.betaToolsEnabled ? (
        <Pressable onPress={() => setSimulateFailure(!simulateFailure)} style={styles.toggle} accessibilityRole="switch" accessibilityState={{ checked: simulateFailure }} testID="simulate-failure">
          <Icon name={simulateFailure ? 'checkbox' : 'square-outline'} size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Simulate a failed payment</Text>
            <Text variant="caption">Beta testing only — lets you see what happens when a payment is declined.</Text>
          </View>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  toggle: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
});
