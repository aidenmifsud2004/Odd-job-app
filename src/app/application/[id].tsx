import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PersonRow } from '../../components/PersonRow';
import { Badge, Button, Card, ErrorState, Header, Icon, Input, KeyValue, Loading, Notice, Screen, Section, Sheet, Text, useFeedback } from '../../components/ui';
import { dateTime, euro } from '../../domain/format';
import { parseEuroInput, priceBreakdown, validateJobAmount } from '../../domain/pricing';
import { APPLICATION_STATUS_LABEL } from '../../domain/status';
import { backend } from '../../services/backend';
import { conflictMessage } from '../../services/conflicts';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, radius, spacing, fs } from '../../theme/tokens';

export default function ApplicationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useApp();
  const fb = useFeedback();
  const [offerOpen, setOfferOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: a, loading, error, reload } = useLoad(() => backend.getApplication(id), [id], { interval: 4000 });

  if (loading && !a) return <Screen header={<Header title="Application" />}><Loading /></Screen>;
  if (error || !a) return <Screen header={<Header title="Application" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;

  const isCustomer = a.viewerRole === 'customer';
  const other = isCustomer ? a.worker : a.customer;
  const jobOpen = a.job.status === 'open';
  const negotiable = a.job.pricing === 'negotiable';
  const st = APPLICATION_STATUS_LABEL[a.status];

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await fn();
      fb.toast(success);
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const sendOffer = async () => {
    const cents = parseEuroInput(amount);
    const v = validateJobAmount(cents, settings);
    if (v) return setErr(v);
    if (cents === a.amountCents) return setErr('Choose a different amount from the current offer.');
    if (!isCustomer && msg.trim().length < 5) return setErr('Please add a short explanation.');
    setErr(null);
    setOfferOpen(false);
    await run(() => backend.makeOffer(a.id, cents!, msg.trim() || null), isCustomer ? 'Counteroffer sent' : 'Revised offer sent');
    setAmount('');
    setMsg('');
  };

  const canCustomerAct = isCustomer && jobOpen && a.status === 'pending' && a.awaiting === 'customer';
  const canWorkerRespond = !isCustomer && jobOpen && a.status === 'countered' && a.awaiting === 'worker';
  const fee = priceBreakdown(a.amountCents, settings);

  let footer: React.ReactNode = null;
  if (canCustomerAct) {
    footer = (
      <>
        <Button title={`Book ${a.worker.name.split(' ')[0]} for ${euro(a.amountCents)}`} size="lg" full onPress={() => router.push(`/checkout/${a.id}`)} testID="select-applicant" />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {negotiable ? <Button title="Counteroffer" variant="outline" onPress={() => setOfferOpen(true)} style={{ flex: 1 }} testID="counteroffer" /> : null}
          <Button
            title="Decline"
            variant="ghost"
            loading={busy}
            style={{ flex: 1 }}
            onPress={async () => {
              if (await fb.confirm({ title: `Decline ${a.worker.name}?`, message: 'They’ll be told they weren’t selected.', confirmLabel: 'Decline', destructive: true }))
                run(() => backend.declineApplication(a.id), 'Application declined');
            }}
          />
        </View>
      </>
    );
  } else if (canWorkerRespond) {
    footer = (
      <>
        <Button title={`Accept ${euro(a.amountCents)}`} size="lg" full loading={busy} onPress={async () => {
            const clash = await conflictMessage(a.job);
            if (clash && !(await fb.confirm({ title: 'Scheduling overlap', message: clash, confirmLabel: 'Accept anyway' }))) return;
            run(() => backend.acceptCounteroffer(a.id), 'Counteroffer accepted');
          }} testID="accept-counter" />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button title="Revise offer" variant="outline" onPress={() => setOfferOpen(true)} style={{ flex: 1 }} />
          <Button
            title="Decline"
            variant="ghost"
            style={{ flex: 1 }}
            onPress={async () => {
              if (await fb.confirm({ title: 'Decline the counteroffer?', message: 'This withdraws your application for this job.', confirmLabel: 'Decline', destructive: true }))
                run(() => backend.declineCounteroffer(a.id), 'Counteroffer declined');
            }}
          />
        </View>
      </>
    );
  } else if (!isCustomer && a.status === 'pending') {
    footer = <Button title="Withdraw application" variant="outline" full loading={busy} onPress={() => run(() => backend.withdrawApplication(a.id), 'Application withdrawn')} />;
  } else if (a.bookingId) {
    footer = <Button title="View booking" size="lg" full onPress={() => router.push(`/booking/${a.bookingId}`)} />;
  }

  return (
    <Screen header={<Header title={isCustomer ? 'Applicant' : 'Your application'} subtitle={a.job.title} />} footer={footer}>
      <Card>
        <PersonRow person={other} role={isCustomer ? 'worker' : 'customer'} onPress={() => router.push(`/user/${other.id}`)} />
      </Card>

      <Card style={{ marginTop: spacing.lg, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="label">{a.status === 'selected' ? 'Agreed payment' : 'Current offer'}</Text>
          <Badge label={a.status === 'pending' && a.awaiting === 'customer' && isCustomer ? 'Waiting for you' : a.status === 'countered' && !isCustomer ? 'Your move' : a.status === 'countered' ? 'Waiting for applicant' : st.label} tone={st.tone} />
        </View>
        <Text variant="priceLarge">{euro(a.amountCents)}</Text>
        <Text variant="caption">{`Advertised: ${euro(a.job.priceCents)} · ${negotiable ? 'Negotiable' : 'Fixed price'}`}</Text>
        {isCustomer && canCustomerAct ? (
          <View style={{ marginTop: spacing.sm }}>
            <KeyValue label="Booking fee" value={euro(fee.feeCents)} muted />
            <KeyValue label="You would pay" value={euro(fee.totalCents)} strong />
          </View>
        ) : null}
      </Card>

      {a.status === 'pending' && isCustomer && !canCustomerAct && !jobOpen ? <Notice style={{ marginTop: spacing.md }}>This job is no longer open.</Notice> : null}
      {a.status === 'outdated' ? <Notice tone="warning" style={{ marginTop: spacing.md }}>The job was changed after this application. It can no longer be accepted under the old terms.</Notice> : null}

      <Section title="Offer history">
        <View style={{ gap: spacing.sm }}>
          {a.offers.map((o, i) => {
            const mine = (o.byRole === 'customer') === isCustomer;
            return (
              <View key={o.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
                <View style={{ maxWidth: '86%', backgroundColor: mine ? colors.primarySoft : colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: 2 }}>
                  <Text variant="caption">{`${o.byRole === 'customer' ? (isCustomer ? 'You' : a.customer.name) : isCustomer ? a.worker.name : 'You'} · ${i === 0 ? 'applied' : 'offered'}`}</Text>
                  <Text variant="bodyStrong">{euro(o.amountCents)}</Text>
                  {o.message ? <Text variant="body">{o.message}</Text> : null}
                  <Text variant="caption" style={{ fontSize: fs(12) }}>{dateTime(o.createdAt)}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </Section>

      <Notice style={{ marginTop: spacing.xl }} icon="lock-closed-outline">
        Offers are private between you two. Messaging opens after booking and simulated payment.
      </Notice>

      <Sheet
        visible={offerOpen}
        onClose={() => setOfferOpen(false)}
        title={isCustomer ? 'Make a counteroffer' : 'Revise your offer'}
        footer={<Button title="Send" onPress={sendOffer} style={{ flex: 1 }} testID="send-offer" />}
      >
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            <Icon name="swap-horizontal-outline" size={18} color={colors.primary} />
            <Text variant="caption">{`Current offer ${euro(a.amountCents)} · minimum ${euro(settings.minJobCents, { compact: true })}`}</Text>
          </View>
          <Input label="Amount" prefix="€" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} placeholder={(a.amountCents / 100).toFixed(0)} error={err} testID="counter-amount" />
          <Input label={isCustomer ? 'Short note (optional)' : 'Why this amount?'} value={msg} onChangeText={setMsg} multiline maxLength={300} counter placeholder={isCustomer ? 'e.g. This is the most I can do.' : 'e.g. I’ll bring extra help so it’s quicker.'} testID="counter-message" />
        </View>
      </Sheet>
    </Screen>
  );
}
