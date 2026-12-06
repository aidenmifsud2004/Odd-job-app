import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Button, Card, Chip, DateTimeSelector, Header, Icon, IconButton, Input, KeyValue, Loading, LocalityField, Notice, ProgressSteps, Screen, SmartImage, Text, useFeedback } from '../components/ui';
import { categoryName } from '../domain/categories';
import { duration, euro } from '../domain/format';
import { parseEuroInput, priceBreakdown, validateJobAmount } from '../domain/pricing';
import { scheduleText } from '../domain/schedule';
import type { JobDraftInput } from '../domain/types';
import { backend } from '../services/backend';
import { friendlyError } from '../services/backend/errors';
import { pickImage } from '../services/media';
import { useApp } from '../state/AppProvider';
import { colors, radius, spacing } from '../theme/tokens';

const STEPS = ['Job details', 'Location', 'Scheduling', 'Payment', 'Review and publish'];
const DURATION_PRESETS = [30, 60, 90, 120, 180, 240, 360, 480];

const blank = (): JobDraftInput => ({
  title: '',
  categoryId: null,
  description: '',
  photos: [],
  mode: null,
  locality: null,
  address: '',
  scheduleType: null,
  scheduledAt: null,
  deadline: null,
  durationMinutes: null,
  priceCents: null,
  pricing: null,
  step: 1,
});

export default function PostJob() {
  const params = useLocalSearchParams<{ draft?: string }>();
  const { categories, settings } = useApp();
  const fb = useFeedback();
  const [d, setD] = useState<JobDraftInput>(blank);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(!!params.draft);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [priceText, setPriceText] = useState('');
  const [customDur, setCustomDur] = useState({ h: '', m: '' });
  const [hasDeadline, setHasDeadline] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<{ id: string; title: string; step: number }[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [uploading, setUploading] = useState(false);
  const draftId = useRef<string | undefined>(params.draft);
  const [hasDraftId, setHasDraftId] = useState(!!params.draft);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // Load an existing draft, or offer to resume one.
  useEffect(() => {
    (async () => {
      if (params.draft) {
        try {
          const loaded = await backend.getDraft(params.draft);
          setD(loaded);
          setStep(loaded.step || 1);
          setPriceText(loaded.priceCents != null ? (loaded.priceCents / 100).toString() : '');
          setHasDeadline(!!loaded.deadline);
        } catch (e) {
          fb.toast(friendlyError(e), { tone: 'error' });
        } finally {
          setLoading(false);
        }
      } else {
        backend.listDrafts().then(setDrafts).catch(() => {});
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.draft]);

  const save = useCallback(async (next: JobDraftInput) => {
    const hasContent = next.title.trim() || next.description.trim() || next.categoryId;
    if (!hasContent) return;
    setSaveState('saving');
    try {
      draftId.current = await backend.saveDraft({ ...next, id: draftId.current });
      setHasDraftId(true);
      dirty.current = false;
      setSaveState('saved');
    } catch {
      setSaveState('idle');
    }
  }, []);

  const ERROR_KEYS: Record<string, string> = { categoryId: 'category', scheduleType: 'schedule', scheduledAt: 'schedule', durationMinutes: 'duration', priceCents: 'price' };
  const update = (patch: Partial<JobDraftInput>) => {
    // Clear the message for any field the person has just changed.
    setErrors((prev) => {
      const keys = Object.keys(patch).map((k) => ERROR_KEYS[k] ?? k);
      if (!keys.some((k) => prev[k])) return prev;
      const n = { ...prev };
      keys.forEach((k) => delete n[k]);
      return n;
    });
    setD((prev) => {
      const next = { ...prev, ...patch };
      dirty.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => save({ ...next, step }), 800);
      return next;
    });
  };

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const validate = (s: number): Record<string, string | null> => {
    const e: Record<string, string | null> = {};
    if (s === 1) {
      if (d.title.trim().length < 4) e.title = 'Give your job a short title (at least 4 characters).';
      if (!d.categoryId) e.category = 'Choose a category.';
      if (d.description.trim().length < 15) e.description = 'Describe the job in a little more detail (at least 15 characters).';
    }
    if (s === 2) {
      if (!d.mode) e.mode = 'Choose in person or remote.';
      if (d.mode === 'in_person') {
        if (!d.locality) e.locality = 'Choose a locality.';
        if (d.address.trim().length < 3) e.address = 'Add the address or meeting point.';
      }
    }
    if (s === 3) {
      if (!d.scheduleType) e.schedule = 'Choose when the job needs doing.';
      if (d.scheduleType === 'scheduled') {
        if (!d.scheduledAt) e.schedule = 'Choose a date and time.';
        else if (Date.parse(d.scheduledAt) < Date.now()) e.schedule = 'Choose a time in the future.';
      }
      if (hasDeadline && (!d.deadline || Date.parse(d.deadline) < Date.now())) e.deadline = 'Choose a deadline in the future.';
      if (!d.durationMinutes || d.durationMinutes < 15) e.duration = 'Add an estimated duration (at least 15 minutes).';
      else if (d.durationMinutes > 7 * 24 * 60) e.duration = 'That duration is too long.';
    }
    if (s === 4) {
      e.price = validateJobAmount(d.priceCents, settings);
      if (!d.pricing) e.pricing = 'Choose fixed price or negotiable.';
    }
    return Object.fromEntries(Object.entries(e).filter(([, v]) => v));
  };

  const goTo = async (s: number) => {
    setStep(s);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    await save({ ...d, step: s });
  };

  const next = async () => {
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length) return;
    await goTo(step + 1);
  };

  const back = () => {
    if (step > 1) {
      setErrors({});
      goTo(step - 1);
    } else close();
  };

  const close = async () => {
    if (dirty.current) await save({ ...d, step });
    if (draftId.current && (d.title || d.description)) fb.toast('Draft saved — find it in My jobs', { icon: 'document-outline', tone: 'info' });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const publish = async () => {
    for (const s of [1, 2, 3, 4]) {
      const e = validate(s);
      if (Object.keys(e).length) {
        setErrors(e);
        setStep(s);
        return;
      }
    }
    setPublishing(true);
    try {
      const id = await backend.saveDraft({ ...d, id: draftId.current, step: 5 });
      draftId.current = id;
      const jobId = await backend.publishDraft(id);
      setPublished(jobId);
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  const addPhoto = async () => {
    try {
      const img = await pickImage();
      if (!img) return;
      setUploading(true);
      const url = await backend.uploadFile(img, 'jobs');
      update({ photos: [...d.photos, url].slice(0, 6) });
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <Screen header={<Header title="Post a job" />}><Loading /></Screen>;

  if (published) {
    return (
      <Screen header={<Header back={false} title="" />} scroll={false}>
        <View style={styles.done}>
          <View style={styles.doneIcon}>
            <Icon name="checkmark" size={40} color={colors.white} />
          </View>
          <Text variant="title" align="center">Your job is live</Text>
          <Text variant="body" align="center" color={colors.textSecondary} style={{ maxWidth: 320 }}>
            People can now apply. You’ll get a notification for each application — take your time choosing.
          </Text>
          <View style={{ gap: spacing.sm, alignSelf: 'stretch', marginTop: spacing.xl }}>
            <Button title="View applications" size="lg" full onPress={() => router.replace(`/manage/${published}`)} testID="view-listing" />
            <Button title="Go to My jobs" variant="ghost" full onPress={() => router.replace('/my-jobs')} />
          </View>
        </View>
      </Screen>
    );
  }

  const fee = d.priceCents && d.priceCents >= settings.minJobCents ? priceBreakdown(d.priceCents, settings) : null;
  const saveHint = saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Draft saved' : undefined;

  return (
    <Screen
      scrollRef={scrollRef}
      header={<Header title="Post a job" subtitle={saveHint} onBack={back} right={<IconButton icon="close" label="Close and keep draft" onPress={close} />} />}
      footer={
        step < 5 ? (
          <Button title="Continue" size="lg" full onPress={next} testID="post-continue" />
        ) : (
          <Button title="Publish job" icon="paper-plane-outline" size="lg" full loading={publishing} onPress={publish} testID="post-publish" />
        )
      }
    >
      <ProgressSteps step={step} total={5} label={STEPS[step - 1]} />

      {step === 1 && drafts.length > 0 && !hasDraftId ? (
        <Notice style={{ marginTop: spacing.lg }} icon="document-outline">
          <Text variant="caption" color={colors.text}>{`You have ${drafts.length} unfinished draft${drafts.length > 1 ? 's' : ''}.`}</Text>
          <Pressable onPress={() => router.replace(`/post-job?draft=${drafts[0].id}`)}>
            <Text variant="bodyStrong" color={colors.primaryDark}>{`Continue “${drafts[0].title}”`}</Text>
          </Pressable>
        </Notice>
      ) : null}

      {step === 1 ? (
        <View style={styles.stepBody}>
          <Text variant="title">What do you need done?</Text>
          <Input label="Job title" value={d.title} onChangeText={(t) => update({ title: t })} placeholder="e.g. Help assemble a desk" maxLength={80} error={errors.title} testID="post-title" />
          <View>
            <Text variant="label" style={{ marginBottom: spacing.sm }}>Category</Text>
            <View style={styles.wrap}>
              {categories.map((c) => (
                <Chip key={c.id} label={c.name} icon={c.icon as never} selected={d.categoryId === c.id} onPress={() => update({ categoryId: c.id })} testID={`category-${c.id}`} />
              ))}
            </View>
            {errors.category ? <Text variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{errors.category}</Text> : null}
          </View>
          <Input
            label="Describe what needs to be done"
            value={d.description}
            onChangeText={(t) => update({ description: t })}
            placeholder="Include anything a helper should know: size of the job, tools available, access, etc."
            multiline
            maxLength={2000}
            counter
            error={errors.description}
            testID="post-description"
          />
          <View>
            <Text variant="label" style={{ marginBottom: spacing.sm }}>Photos (optional)</Text>
            <View style={styles.wrap}>
              {d.photos.map((p, i) => (
                <View key={p + i}>
                  <SmartImage uri={p} style={styles.thumb} />
                  <Pressable style={styles.remove} onPress={() => update({ photos: d.photos.filter((_, j) => j !== i) })} accessibilityLabel="Remove photo">
                    <Icon name="close" size={14} color={colors.white} />
                  </Pressable>
                </View>
              ))}
              {d.photos.length < 6 ? (
                <Pressable style={[styles.thumb, styles.addPhoto]} onPress={addPhoto} disabled={uploading} accessibilityRole="button" accessibilityLabel="Add photo">
                  <Icon name={uploading ? 'hourglass-outline' : 'camera-outline'} size={22} color={colors.primary} />
                  <Text variant="caption" color={colors.primaryDark}>{uploading ? 'Adding…' : 'Add photo'}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <Notice icon="shield-checkmark-outline">
            Keep it to everyday, low-risk tasks. During the beta, please don’t post electrical, gas or plumbing work, work at height, childcare or care work, driving people, or anything that needs a licence.
          </Notice>
        </View>
      ) : null}

      {step === 2 ? (
        <View style={styles.stepBody}>
          <Text variant="title">Where is the job?</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {([
              { v: 'in_person', t: 'In person', b: 'Someone comes to you or meets you', i: 'walk-outline' },
              { v: 'remote', t: 'Remote', b: 'Can be done online, from anywhere', i: 'laptop-outline' },
            ] as const).map((o) => (
              <Pressable key={o.v} onPress={() => update({ mode: o.v })} style={[styles.optionCard, d.mode === o.v && styles.optionActive]} accessibilityRole="radio" accessibilityState={{ checked: d.mode === o.v }} testID={`mode-${o.v}`}>
                <Icon name={o.i} size={26} color={d.mode === o.v ? colors.primary : colors.textSecondary} />
                <Text variant="bodyStrong">{o.t}</Text>
                <Text variant="caption">{o.b}</Text>
              </Pressable>
            ))}
          </View>
          {errors.mode ? <Text variant="caption" color={colors.danger}>{errors.mode}</Text> : null}
          {d.mode === 'in_person' ? (
            <>
              <LocalityField value={d.locality} onChange={(v) => update({ locality: v })} error={errors.locality} />
              <Input label="Exact address or meeting point" value={d.address} onChangeText={(t) => update({ address: t })} placeholder="e.g. Flat 4, 12 Triq ..." maxLength={200} error={errors.address} testID="post-address" />
              <Notice icon="lock-closed-outline">Only your locality is shown publicly. The exact address is revealed only to the worker you book, after payment is confirmed.</Notice>
            </>
          ) : d.mode === 'remote' ? (
            <Notice icon="globe-outline">Remote jobs don’t need an address. They are shown to everyone, wherever they are.</Notice>
          ) : null}
        </View>
      ) : null}

      {step === 3 ? (
        <View style={styles.stepBody}>
          <Text variant="title">When does it need doing?</Text>
          <View style={styles.wrap}>
            <Chip label="ASAP" icon="flash-outline" selected={d.scheduleType === 'asap'} onPress={() => update({ scheduleType: 'asap', scheduledAt: null })} testID="schedule-asap" />
            <Chip label="Specific date and time" icon="calendar-outline" selected={d.scheduleType === 'scheduled'} onPress={() => update({ scheduleType: 'scheduled' })} testID="schedule-scheduled" />
            <Chip label="Flexible" icon="leaf-outline" selected={d.scheduleType === 'flexible'} onPress={() => update({ scheduleType: 'flexible', scheduledAt: null })} testID="schedule-flexible" />
          </View>
          {d.scheduleType === 'scheduled' ? <DateTimeSelector value={d.scheduledAt} onChange={(iso) => update({ scheduledAt: iso })} /> : null}
          {errors.schedule ? <Text variant="caption" color={colors.danger}>{errors.schedule}</Text> : null}
          {d.mode === 'remote' && d.scheduleType !== 'scheduled' ? (
            <View style={{ gap: spacing.sm }}>
              <Chip label={hasDeadline ? 'Completion deadline: on' : 'Add a completion deadline'} icon="flag-outline" selected={hasDeadline} onPress={() => { setHasDeadline(!hasDeadline); if (hasDeadline) update({ deadline: null }); }} />
              {hasDeadline ? <DateTimeSelector value={d.deadline} onChange={(iso) => update({ deadline: iso })} /> : null}
              {errors.deadline ? <Text variant="caption" color={colors.danger}>{errors.deadline}</Text> : null}
            </View>
          ) : null}
          <View>
            <Text variant="subheading" style={{ marginTop: spacing.md }}>How long will it take?</Text>
            <Text variant="caption" style={{ marginBottom: spacing.sm }}>A rough estimate helps people decide.</Text>
            <View style={styles.wrap}>
              {DURATION_PRESETS.map((m) => (
                <Chip key={m} label={duration(m)} selected={d.durationMinutes === m} onPress={() => { setCustomDur({ h: '', m: '' }); update({ durationMinutes: m }); }} testID={`duration-${m}`} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Input label="Or hours" keyboardType="number-pad" value={customDur.h} maxLength={3} onChangeText={(h) => { const c = { ...customDur, h: h.replace(/\D/g, '') }; setCustomDur(c); update({ durationMinutes: (parseInt(c.h || '0', 10) * 60 + parseInt(c.m || '0', 10)) || null }); }} placeholder="0" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Minutes" keyboardType="number-pad" value={customDur.m} maxLength={2} onChangeText={(m) => { const c = { ...customDur, m: m.replace(/\D/g, '') }; setCustomDur(c); update({ durationMinutes: (parseInt(c.h || '0', 10) * 60 + parseInt(c.m || '0', 10)) || null }); }} placeholder="0" />
              </View>
            </View>
            {errors.duration ? <Text variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{errors.duration}</Text> : null}
          </View>
        </View>
      ) : null}

      {step === 4 ? (
        <View style={styles.stepBody}>
          <Text variant="title">How much are you willing to pay?</Text>
          <Input
            label="Job payment"
            prefix="€"
            keyboardType="decimal-pad"
            value={priceText}
            onChangeText={(t) => { setPriceText(t); update({ priceCents: parseEuroInput(t) }); }}
            placeholder="40"
            helper={`Minimum ${euro(settings.minJobCents, { compact: true })}. The worker receives the full amount.`}
            error={errors.price}
            testID="post-price"
          />
          <Text variant="subheading">Are you open to alternative offers?</Text>
          {([
            { v: 'fixed', t: 'Fixed price', b: 'People apply for exactly this amount. Quick and simple.' },
            { v: 'negotiable', t: 'Negotiable', b: 'People can accept your price or offer a different amount with a short reason. You can accept, decline or counter.' },
          ] as const).map((o) => (
            <Pressable key={o.v} onPress={() => update({ pricing: o.v })} style={[styles.optionRow, d.pricing === o.v && styles.optionActive]} accessibilityRole="radio" accessibilityState={{ checked: d.pricing === o.v }} testID={`pricing-${o.v}`}>
              <Icon name={d.pricing === o.v ? 'radio-button-on' : 'radio-button-off'} size={22} color={d.pricing === o.v ? colors.primary : colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{o.t}</Text>
                <Text variant="caption">{o.b}</Text>
              </View>
            </Pressable>
          ))}
          {errors.pricing ? <Text variant="caption" color={colors.danger}>{errors.pricing}</Text> : null}
          {fee ? (
            <Card style={{ gap: 2 }}>
              <Text variant="label" style={{ marginBottom: spacing.xs }}>Estimated cost when you book</Text>
              <KeyValue label="Worker receives" value={euro(fee.workerReceivesCents)} />
              <KeyValue label={`Odd Job booking fee (${settings.bookingFeeBps / 100}%, min ${euro(settings.minBookingFeeCents)})`} value={euro(fee.feeCents)} muted />
              <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.xs }} />
              <KeyValue label="You pay in total" value={euro(fee.totalCents)} strong />
              <Text variant="caption" style={{ marginTop: spacing.xs }}>Publishing is free. You only pay when you book someone. If you agree a different amount, the fee is recalculated.</Text>
            </Card>
          ) : null}
        </View>
      ) : null}

      {step === 5 ? (
        <View style={styles.stepBody}>
          <Text variant="title">Review your job</Text>
          <ReviewBlock title="Job details" onEdit={() => goTo(1)}>
            <Text variant="subheading">{d.title}</Text>
            <Text variant="caption">{categoryName(categories, d.categoryId)}</Text>
            <Text variant="body" style={{ marginTop: spacing.xs }}>{d.description}</Text>
            {d.photos.length ? (
              <View style={[styles.wrap, { marginTop: spacing.sm }]}>
                {d.photos.map((p, i) => <SmartImage key={p + i} uri={p} style={styles.thumbSmall} />)}
              </View>
            ) : <Text variant="caption">No photos</Text>}
          </ReviewBlock>
          <ReviewBlock title="Location" onEdit={() => goTo(2)}>
            <Text variant="body">{d.mode === 'remote' ? 'Remote' : `In person · ${d.locality ?? ''}`}</Text>
            {d.mode === 'in_person' ? <Text variant="caption">{`Address (private until booking): ${d.address}`}</Text> : null}
          </ReviewBlock>
          <ReviewBlock title="Scheduling" onEdit={() => goTo(3)}>
            <Text variant="body">{d.scheduleType ? scheduleText({ scheduleType: d.scheduleType, scheduledAt: d.scheduledAt, deadline: d.deadline, mode: d.mode ?? 'in_person' }) : '—'}</Text>
            <Text variant="caption">{`Estimated duration: ${d.durationMinutes ? duration(d.durationMinutes) : '—'}`}</Text>
          </ReviewBlock>
          <ReviewBlock title="Payment" onEdit={() => goTo(4)}>
            <KeyValue label="Job payment" value={d.priceCents ? euro(d.priceCents) : '—'} strong />
            <KeyValue label="Pricing" value={d.pricing === 'fixed' ? 'Fixed price' : 'Negotiable'} muted />
            {fee ? <KeyValue label="Estimated booking fee" value={euro(fee.feeCents)} muted /> : null}
            {fee ? <KeyValue label="Estimated total you pay" value={euro(fee.totalCents)} strong /> : null}
          </ReviewBlock>
          <Notice icon="flask-outline">Publishing is free. Payments are simulated during the beta.</Notice>
        </View>
      ) : null}
    </Screen>
  );
}

function ReviewBlock({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <Text variant="label">{title}</Text>
        <Button title="Edit" variant="ghost" size="sm" onPress={onEdit} />
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  stepBody: { gap: spacing.lg, marginTop: spacing.xl },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  thumb: { width: 92, height: 92, borderRadius: radius.md },
  thumbSmall: { width: 64, height: 64, borderRadius: radius.sm },
  addPhoto: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: colors.surface },
  remove: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(48,38,62,0.7)', alignItems: 'center', justifyContent: 'center' },
  optionCard: { flex: 1, gap: 4, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionActive: { borderColor: colors.primary, backgroundColor: '#F3EEFB' },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  doneIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
});
