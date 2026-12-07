import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import { Badge, Button, Card, Chip, ErrorState, Header, Input, Loading, Notice, Screen, Section, Text, useFeedback } from '../../components/ui';
import { dateTime, time24 } from '../../domain/format';
import { SAFETY_CATEGORIES } from '../../domain/reviewTags';
import { scheduleText } from '../../domain/schedule';
import { useNow } from '../../hooks/useNow';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useLoad } from '../../state/useLoad';
import {
  CHECK_IN_OPTIONS,
  confirmSafe,
  getSafety,
  isMissed,
  loadSafety,
  logSafety,
  setTrustedContact,
  startCheckIns,
  stopCheckIns,
  subscribeSafety,
  type SafetyState,
} from '../../state/safety';
import { colors, spacing } from '../../theme/tokens';

const EMERGENCY_NUMBER = '112';

function useSafetyState(): SafetyState {
  const [s, setS] = useState(getSafety());
  useEffect(() => {
    loadSafety().then(setS);
    return subscribeSafety(setS);
  }, []);
  return s;
}

/**
 * Safety tools for a booking. Everything is manual and explicit: nothing is sent
 * to anyone unless the person chooses to share it, and there is no tracking.
 */
export default function SafetyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fb = useFeedback();
  const now = useNow(15000);
  const safety = useSafetyState();
  const { data: b, loading, error, reload } = useLoad(() => backend.getBooking(id), [id]);
  const [includeAddress, setIncludeAddress] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [editingContact, setEditingContact] = useState(false);
  const [custom, setCustom] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  if (loading && !b) return <Screen header={<Header title="Safety" />}><Loading /></Screen>;
  if (error || !b) return <Screen header={<Header title="Safety" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;

  const isCustomer = b.viewerRole === 'customer';
  const other = isCustomer ? b.worker : b.customer;
  const contact = safety.trustedContact;
  const checkIn = safety.checkIns[b.id];
  const missed = checkIn ? isMissed(checkIn, now) : false;
  const log = safety.log[b.id] ?? [];
  const lastArrived = [...log].reverse().find((l) => l.type === 'arrived');
  const lastLeft = [...log].reverse().find((l) => l.type === 'left');

  const shareText = () =>
    [
      'Sharing my Odd Job booking with you for safety (Odd Job beta).',
      `Job: ${b.job.title}${b.job.isDemo || other.isDemo ? ' (demo)' : ''}`,
      `With: ${other.name}${other.isDemo ? ' (simulated demo person)' : ''}`,
      `When: ${scheduleText(b.job)}`,
      b.job.mode === 'remote' ? 'Where: remote' : includeAddress && b.address ? `Where: ${b.address}` : b.job.locality ? `Area: ${b.job.locality}` : null,
      `Booking reference: ${b.id.slice(0, 8).toUpperCase()}`,
    ]
      .filter(Boolean)
      .join('\n');

  const share = async () => {
    const text = shareText();
    const ok = await fb.confirm({
      title: 'Share these booking details?',
      message: `${text}\n\nYou choose who receives this in the next step. Odd Job doesn’t send it anywhere.`,
      confirmLabel: 'Choose who to share with',
    });
    if (!ok) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
        await navigator.clipboard.writeText(text);
        fb.toast('Copied — paste it into a message to someone you trust');
        return;
      }
      await Share.share({ message: text });
    } catch {
      // Closing the share sheet isn't an error.
    }
  };

  const textContact = async (message: string) => {
    if (!contact) return;
    const sep = Platform.OS === 'ios' || (Platform.OS === 'web' && /iPhone|iPad/.test(navigator.userAgent)) ? '&' : '?';
    Linking.openURL(`sms:${contact.phone}${sep}body=${encodeURIComponent(message)}`).catch(() => fb.toast('Couldn’t open your messages app.', { tone: 'error' }));
  };

  const call112 = async () => {
    const ok = await fb.confirm({ title: `Call ${EMERGENCY_NUMBER}?`, message: 'This calls the Malta emergency number (police, ambulance, fire) from your phone.', confirmLabel: `Call ${EMERGENCY_NUMBER}`, destructive: true });
    if (ok) Linking.openURL(`tel:${EMERGENCY_NUMBER}`).catch(() => fb.toast(`Please dial ${EMERGENCY_NUMBER} on your phone.`, { tone: 'error' }));
  };

  const saveContact = async () => {
    const phone = contactPhone.replace(/[^\d+]/g, '');
    if (!contactName.trim() || phone.length < 6) {
      fb.toast('Please add a name and a phone number.', { tone: 'error' });
      return;
    }
    await setTrustedContact({ name: contactName.trim().slice(0, 60), phone });
    setEditingContact(false);
    fb.toast('Trusted contact saved on this device');
  };

  const begin = async (mins: number) => {
    await startCheckIns(b.id, b.job.title, mins);
    fb.toast(`Check-in reminders on: every ${mins >= 60 && mins % 60 === 0 ? `${mins / 60} hr` : `${mins} min`}`);
  };

  const record = async (type: 'arrived' | 'left') => {
    await logSafety(b.id, type);
    fb.toast(type === 'arrived' ? 'Noted: arrived safely' : 'Noted: left safely');
    if (contact) {
      const ok = await fb.confirm({ title: `Let ${contact.name} know?`, message: 'We’ll open your messages app with a short text. You press send.', confirmLabel: 'Open messages', cancelLabel: 'Not now' });
      if (ok) textContact(type === 'arrived' ? `I’ve arrived safely at my Odd Job booking (${b.job.title}).` : `I’ve left my Odd Job booking safely (${b.job.title}).`);
    }
  };

  const submitReport = async () => {
    if (!category) return fb.toast('Please choose what happened.', { tone: 'error' });
    const ok = await fb.confirm({ title: 'Send this safety report?', message: 'The Odd Job beta team will read it. It does not alert the police or emergency services.', confirmLabel: 'Send report' });
    if (!ok) return;
    setBusy('report');
    try {
      await backend.reportSafety(b.id, { category, description: details.trim() });
      setCategory(null);
      setDetails('');
      fb.toast('Report sent. Thank you for telling us.');
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const block = async () => {
    const ok = await fb.confirm({
      title: `Block ${other.name}?`,
      message: 'They won’t be able to message you or apply to your jobs. Blocking doesn’t cancel this booking: cancel it or raise a dispute from the booking if needed.',
      confirmLabel: 'Block',
      destructive: true,
    });
    if (!ok) return;
    setBusy('block');
    try {
      await backend.blockUser(other.id);
      fb.toast(`${other.name} is blocked`);
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen header={<Header title="Safety" subtitle={b.job.title} />}>
      <Notice icon="information-circle-outline">
        <Text variant="body" color={colors.text}>
          These tools help you keep someone informed. Odd Job does not track your location, does not monitor bookings and does not alert anyone automatically — including if you miss a check-in.
        </Text>
      </Notice>

      {missed ? (
        <Notice tone="danger" icon="alert-circle-outline" style={{ marginTop: spacing.lg }}>
          <Text variant="bodyStrong">You missed a check-in</Text>
          <Text variant="caption" color={colors.text}>No one has been told. If you need help, call {EMERGENCY_NUMBER} or contact someone you trust.</Text>
          <Button title="I’m safe" size="sm" onPress={() => confirmSafe(b.id)} testID="missed-safe" />
        </Notice>
      ) : null}

      <Card style={{ marginTop: spacing.lg, gap: spacing.sm, borderColor: colors.danger, borderWidth: 1 }}>
        <Text variant="subheading">In an emergency</Text>
        <Text variant="caption" color={colors.text}>{`If you or someone else is in danger, call ${EMERGENCY_NUMBER} (police, ambulance and fire in Malta). It’s free and works from any phone.`}</Text>
        <Button title={`Call ${EMERGENCY_NUMBER}`} icon="call-outline" variant="danger" size="lg" full onPress={call112} testID="call-112" />
      </Card>

      <Section title="Trusted contact">
        <Card style={{ gap: spacing.sm }}>
          {contact && !editingContact ? (
            <>
              <Text variant="bodyStrong">{contact.name}</Text>
              <Text variant="caption">{contact.phone}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                <Button title="Call" icon="call-outline" variant="secondary" size="sm" onPress={() => Linking.openURL(`tel:${contact.phone}`).catch(() => {})} />
                <Button title="Text booking details" icon="chatbox-outline" variant="secondary" size="sm" onPress={() => textContact(shareText())} testID="text-contact" />
                <Button title="Change" variant="ghost" size="sm" onPress={() => { setContactName(contact.name); setContactPhone(contact.phone); setEditingContact(true); }} />
              </View>
            </>
          ) : (
            <>
              <Text variant="caption" color={colors.text}>Someone you trust, like a friend or family member. Saved on this device only — Odd Job never contacts them.</Text>
              <Input label="Name" value={contactName} onChangeText={setContactName} maxLength={60} testID="contact-name" />
              <Input label="Phone number" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" maxLength={20} placeholder="+356 …" testID="contact-phone" />
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button title="Save contact" size="sm" onPress={saveContact} testID="save-contact" />
                {contact ? <Button title="Remove" variant="ghost" size="sm" onPress={async () => { await setTrustedContact(null); setEditingContact(false); }} /> : null}
              </View>
            </>
          )}
        </Card>
      </Section>

      <Section title="Share booking details">
        <Card style={{ gap: spacing.sm }}>
          <Text variant="caption" color={colors.text}>Send the job, the other person’s name and the time to someone you choose. You’ll see exactly what’s shared first.</Text>
          {b.job.mode !== 'remote' && b.address ? (
            <Chip label="Include the address" icon={includeAddress ? 'checkmark' : 'home-outline'} selected={includeAddress} onPress={() => setIncludeAddress(!includeAddress)} testID="share-include-address" />
          ) : null}
          <Button title="Share details" icon="share-outline" variant="secondary" onPress={share} testID="share-booking" />
        </Card>
      </Section>

      <Section title="Check-in reminders">
        <Card style={{ gap: spacing.sm }}>
          {checkIn ? (
            <>
              <Text variant="bodyStrong">{`Next check-in at ${time24(checkIn.nextAt)}`}</Text>
              <Text variant="caption">{`Every ${checkIn.intervalMinutes >= 60 ? `${checkIn.intervalMinutes / 60} hr` : `${checkIn.intervalMinutes} min`}. We’ll ask “Are you safe?”.`}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button title="I’m safe now" size="sm" onPress={() => confirmSafe(b.id)} testID="checkin-safe" />
                <Button title="Turn off" variant="ghost" size="sm" onPress={() => stopCheckIns(b.id)} testID="checkin-off" />
              </View>
            </>
          ) : (
            <>
              <Text variant="caption" color={colors.text}>Get an “Are you safe?” reminder while you work. Choose how often:</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {CHECK_IN_OPTIONS.map((m) => <Chip key={m} label={m >= 60 ? `${m / 60} hr` : `${m} min`} onPress={() => begin(m)} testID={`checkin-${m}`} />)}
              </View>
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}>
                  <Input label="Custom (minutes)" value={custom} onChangeText={(t) => setCustom(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} testID="checkin-custom" />
                </View>
                <Button title="Set" variant="secondary" onPress={() => { const m = Number(custom); if (m >= 5 && m <= 480) begin(m); else fb.toast('Choose between 5 and 480 minutes.', { tone: 'error' }); }} testID="checkin-custom-set" />
              </View>
            </>
          )}
          <Text variant="caption">Reminders only appear while Odd Job is open on your phone. If the app or browser is closed, you won’t be reminded, and missing a check-in doesn’t alert anyone.</Text>
        </Card>
      </Section>

      {b.job.mode !== 'remote' ? (
        <Section title="Arrival and departure">
          <Card style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button title="Arrived safely" icon="enter-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => record('arrived')} testID="arrived-safely" />
              <Button title="Left safely" icon="exit-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => record('left')} testID="left-safely" />
            </View>
            {lastArrived || lastLeft ? (
              <Text variant="caption">{[lastArrived ? `Arrived ${dateTime(lastArrived.at)}` : null, lastLeft ? `Left ${dateTime(lastLeft.at)}` : null].filter(Boolean).join(' · ')}</Text>
            ) : (
              <Text variant="caption">A private note on this device. If you’ve saved a trusted contact, you can text them too.</Text>
            )}
          </Card>
        </Section>
      ) : null}

      <Section title="Report a safety concern">
        <Card style={{ gap: spacing.sm }}>
          <Text variant="caption" color={colors.text}>Tell the Odd Job team privately. The other person isn’t told who reported. Serious issues belong here, not in a review.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {SAFETY_CATEGORIES.map((c) => <Chip key={c.id} label={c.label} selected={category === c.id} onPress={() => setCategory(c.id)} testID={`safety-cat-${c.id}`} />)}
          </View>
          <Input label="What happened? (optional)" value={details} onChangeText={setDetails} multiline maxLength={1000} counter testID="safety-details" />
          <Button title="Send report" icon="flag-outline" loading={busy === 'report'} onPress={submitReport} testID="send-safety-report" />
          {b.mySafetyReports.length ? (
            <View style={{ gap: spacing.xs }}>
              {b.mySafetyReports.map((r) => (
                <View key={r.id} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                  <Badge label={r.status === 'open' ? 'Open' : 'Closed'} tone={r.status === 'open' ? 'warning' : 'muted'} small />
                  <Text variant="caption" style={{ flex: 1 }}>{`${SAFETY_CATEGORIES.find((c) => c.id === r.category)?.label ?? 'Report'} · ${dateTime(r.createdAt)}`}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text variant="caption">During the beta, reports are reviewed by the founder, not a 24-hour team. They are not an emergency service.</Text>
        </Card>
      </Section>

      <Section title={`Block ${other.name.split(' ')[0]}`}>
        <Button title={`Block ${other.name}`} icon="ban-outline" variant="outline" full loading={busy === 'block'} onPress={block} testID="safety-block" />
      </Section>

      <Button title="Back to the job" variant="ghost" full onPress={() => (b.status === 'in_progress' || b.status === 'completion_requested' ? router.replace(`/active/${b.id}`) : router.back())} />
    </Screen>
  );
}
