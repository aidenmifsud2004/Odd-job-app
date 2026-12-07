import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, DateTimeSelector, ErrorState, Header, Input, Loading, LocalityField, Notice, Screen, Section, Text, useFeedback } from '../../components/ui';
import { duration } from '../../domain/format';
import { parseEuroInput } from '../../domain/pricing';
import { scheduleText } from '../../domain/schedule';
import type { JobDetails } from '../../domain/types';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { spacing } from '../../theme/tokens';

export default function EditJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { categories } = useApp();
  const fb = useFeedback();
  const [job, setJob] = useState<JobDetails | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ title: '', description: '', categoryId: '', price: '', pricing: 'fixed' as 'fixed' | 'negotiable', durationMinutes: 60, scheduleType: 'flexible' as 'asap' | 'scheduled' | 'flexible', scheduledAt: null as string | null, locality: null as string | null, address: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    backend.getJob(id).then((j) => {
      setJob(j);
      setF({ title: j.title, description: j.description, categoryId: j.categoryId, price: (j.priceCents / 100).toString(), pricing: j.pricing, durationMinutes: j.durationMinutes, scheduleType: j.scheduleType, scheduledAt: j.scheduledAt, locality: j.locality, address: j.address ?? '' });
    }).catch((e) => setErr(friendlyError(e)));
  }, [id]);

  if (err) return <Screen header={<Header title="Edit job" />}><ErrorState message={err} /></Screen>;
  if (!job) return <Screen header={<Header title="Edit job" />}><Loading /></Screen>;

  const save = async () => {
    const cents = parseEuroInput(f.price);
    if (cents == null) return fb.toast('Enter a valid amount', { tone: 'error' });
    const ok = await fb.confirm({ title: 'Save changes?', message: 'Anyone who has already applied will be told the job changed and will need to apply again under the new terms.', confirmLabel: 'Save changes' });
    if (!ok) return;
    setBusy(true);
    try {
      await backend.editJob(job.id, {
        title: f.title,
        description: f.description,
        categoryId: f.categoryId,
        priceCents: cents,
        pricing: f.pricing,
        ...(job.endAt
          ? {}
          : { durationMinutes: f.durationMinutes, scheduleType: f.scheduleType, scheduledAt: f.scheduleType === 'scheduled' ? f.scheduledAt : null }),
        ...(job.mode === 'in_person' ? { locality: f.locality, address: f.address } : {}),
      });
      fb.toast('Job updated');
      router.back();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header title="Edit job" />} footer={<Button title="Save changes" size="lg" full loading={busy} onPress={save} />}>
      <Notice icon="information-circle-outline">Editing an open listing resets existing applications so nobody is booked under old terms.</Notice>
      <View style={{ gap: spacing.lg, marginTop: spacing.lg }}>
        <Input label="Title" value={f.title} onChangeText={(t) => setF({ ...f, title: t })} maxLength={80} />
        <Input label="Description" value={f.description} onChangeText={(t) => setF({ ...f, description: t })} multiline maxLength={2000} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {categories.map((c) => <Chip key={c.id} label={c.name} selected={f.categoryId === c.id} onPress={() => setF({ ...f, categoryId: c.id })} />)}
        </View>
        <Input label="Payment" prefix="€" keyboardType="decimal-pad" value={f.price} onChangeText={(t) => setF({ ...f, price: t })} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Chip label="Fixed price" selected={f.pricing === 'fixed'} onPress={() => setF({ ...f, pricing: 'fixed' })} />
          <Chip label="Negotiable" selected={f.pricing === 'negotiable'} onPress={() => setF({ ...f, pricing: 'negotiable' })} />
        </View>
        {job.mode === 'in_person' ? (
          <>
            <LocalityField value={f.locality} onChange={(v) => setF({ ...f, locality: v })} />
            <Input label="Exact address" value={f.address} onChangeText={(t) => setF({ ...f, address: t })} />
          </>
        ) : null}
      </View>
      <Section title="Timing">
        {job.endAt ? (
          <Notice icon="calendar-number-outline">{`Multi-day job: ${scheduleText(job)}. To change the days, withdraw this listing and post it again.`}</Notice>
        ) : (
        <>
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Chip label="ASAP" selected={f.scheduleType === 'asap'} onPress={() => setF({ ...f, scheduleType: 'asap' })} />
          <Chip label="Specific date and time" selected={f.scheduleType === 'scheduled'} onPress={() => setF({ ...f, scheduleType: 'scheduled' })} />
          <Chip label="Flexible" selected={f.scheduleType === 'flexible'} onPress={() => setF({ ...f, scheduleType: 'flexible' })} />
        </View>
        {f.scheduleType === 'scheduled' ? <DateTimeSelector value={f.scheduledAt} onChange={(iso) => setF({ ...f, scheduledAt: iso })} /> : null}
        <Text variant="label" style={{ marginTop: spacing.md }}>Estimated duration</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          {[15, 30, 60, 90, 120, 180, 240, 360, 480].map((m) => <Chip key={m} label={duration(m)} selected={f.durationMinutes === m} onPress={() => setF({ ...f, durationMinutes: m })} />)}
        </View>
        </>
        )}
      </Section>
    </Screen>
  );
}
