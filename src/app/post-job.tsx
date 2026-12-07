import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Button, Card, Chip, DateTimeSelector, Header, Icon, IconButton, Input, KeyValue, Loading, LocalityField, Notice, ProgressSteps, Screen, SmartImage, Text, useFeedback } from '../components/ui';
import { categoryName } from '../domain/categories';
import { duration, euro } from '../domain/format';
import { parseEuroInput, priceBreakdown, validateJobAmount } from '../domain/pricing';
import { scheduleText } from '../domain/schedule';
import { DURATION_KINDS, durationKindOf, jobDurationText, multiDayProblem, multiDayRange, workingDays, type DurationKind } from '../domain/duration';
import { BONUS_MIN_CENTS, BONUS_WINDOWS, bonusAllowedFor, bonusProblem, bonusWindowText, maxBonusCents } from '../domain/bonus';
import type { JobDraftInput } from '../domain/types';
import { backend } from '../services/backend';
import { friendlyError } from '../services/backend/errors';
import { pickImage } from '../services/media';
import { useApp } from '../state/AppProvider';
import { colors, radius, spacing } from '../theme/tokens';

const STEPS = ['Job details', 'Location', 'Scheduling', 'Payment', 'Review and publish'];
const HOUR_PRESETS = [60, 120, 180, 240, 300, 360, 420, 480];
const DAILY_PRESETS = [120, 240, 360, 480];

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
  endAt: null,
  dailyMinutes: null,
  scheduleNotes: null,
  bonusCents: null,
  bonusWindowMinutes: null,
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
  const [bonusText, setBonusText] = useState('');
  const [customDur, setCustomDur] = useState({ h: '', m: '' });
  const [durKind, setDurKind] = useState<DurationKind | null>(null);
  const [hasDeadline, setHasDeadline] = useState(false);
  const [publishing, setPublishing] = useState(false);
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
          setBonusText(loaded.bonusCents != null ? (loaded.bonusCents / 100).toString() : '');
          setHasDeadline(!!loaded.deadline);
          setDurKind(durationKindOf(loaded.durationMinutes, loaded.endAt));
          if (loaded.durationMinutes && !loaded.endAt && ![15, 30, ...HOUR_PRESETS].includes(loaded.durationMinutes))
            setCustomDur({ h: String(Math.floor(loaded.durationMinutes / 60) || ''), m: String(loaded.durationMinutes % 60 || '') });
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

  const ERROR_KEYS: Record<string, string> = { categoryId: 'category', scheduleType: 'schedule', scheduledAt: 'schedule', durationMinutes: 'duration', priceCents: 'price', bonusCents: 'bonus', bonusWindowMinutes: 'bonus' };
  const update = (patch: Partial<JobDraftInput>) => {
    // Clear the message for any field the person has just changed.
    setErrors((prev) => {
      const keys = Object.keys(patch).map((k) => ERROR_KEYS[k] ?? k);
      if (!keys.some((k) => prev[k])) return prev;
      const n = { ...prev };
      keys.forEach((k) => delete n[k]);
      return n;
    });
    // A bonus is only for single-day ASAP jobs outside moving and lifting: drop it if that changes.
    if (!bonusAllowedFor({ ...d, ...patch })) setBonusText('');
    setD((prev) => {
      const next = { ...prev, ...patch };
      if (!bonusAllowedFor(next)) {
        next.bonusCents = null;
        next.bonusWindowMinutes = null;
      }
      dirty.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => save({ ...next, step }), 800);
      return next;
    });
  };

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  /** Multi-day total = days × minutes per day. */
  const withTotal = (x: JobDraftInput): JobDraftInput => {
    if (!x.endAt || !x.scheduledAt || !x.dailyMinutes) return x;
    const days = workingDays(x.scheduledAt, x.endAt);
    return days >= 2 ? { ...x, durationMinutes: days * x.dailyMinutes } : x;
  };

  const pickKind = (k: DurationKind) => {
    setDurKind(k);
    setCustomDur({ h: '', m: '' });
    const single = { endAt: null, dailyMinutes: null };
    if (k === 'under30') update({ ...single, durationMinutes: 15 });
    else if (k === 'm30') update({ ...single, durationMinutes: 30 });
    else if (k === 'hours') update({ ...single, durationMinutes: HOUR_PRESETS.includes(d.durationMinutes ?? 0) ? d.durationMinutes : null });
    else if (k === 'over8' || k === 'custom') update({ ...single, durationMinutes: null });
    else update({ scheduleType: 'scheduled', deadline: null, durationMinutes: null });
  };

  const setCustom = (c: { h: string; m: string }) => {
    setCustomDur(c);
    update({ durationMinutes: parseInt(c.h || '0', 10) * 60 + parseInt(c.m || '0', 10) || null });
  };

  const pickEndDay = (iso: string) => {
    if (!d.scheduledAt) return;
    const start = new Date(d.scheduledAt);
    const end = new Date(iso);
    end.setHours(start.getHours(), start.getMinutes(), 0, 0);
    update(withTotal({ ...d, endAt: end.toISOString() }));
  };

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
      if (d.endAt) {
        const md = multiDayProblem(withTotal(d));
        if (md) e.duration = md;
      } else if (!d.durationMinutes || d.durationMinutes < 15) e.duration = 'Add an estimated duration (at least 15 minutes).';
      else if (d.durationMinutes > 24 * 60) e.duration = 'For anything longer than a day, choose “Multiple days”.';
    }
    if (s === 4) {
      e.price = validateJobAmount(d.priceCents, settings);
      if (!d.pricing) e.pricing = 'Choose fixed price or negotiable.';
      if (bonusAllowedFor(d) && d.bonusCents !== null) e.bonus = bonusProblem(d);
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
      // Replace the form with the confirmation so Back can't return to it.
      router.replace({ pathname: '/done', params: { kind: 'posted', id: jobId } });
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

  const fee = d.priceCents && d.priceCents >= settings.minJobCents ? priceBreakdown(d.priceCents, settings) : null;
  const canBonus = bonusAllowedFor(d);
  const hasBonus = canBonus && d.bonusCents != null;
  const feeMax = fee && hasBonus && d.bonusCents ? priceBreakdown(d.priceCents! + d.bonusCents, settings) : null;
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
                    <Icon name="close" size={14} color={colors.onScrim} />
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
            <Chip label="ASAP" icon="flash-outline" selected={d.scheduleType === 'asap'} onPress={() => { if (durKind === 'multi') setDurKind(null); update({ scheduleType: 'asap', scheduledAt: null, endAt: null, dailyMinutes: null, ...(durKind === 'multi' ? { durationMinutes: null } : {}) }); }} testID="schedule-asap" />
            <Chip label="Specific date and time" icon="calendar-outline" selected={d.scheduleType === 'scheduled'} onPress={() => update({ scheduleType: 'scheduled' })} testID="schedule-scheduled" />
            <Chip label="Flexible" icon="leaf-outline" selected={d.scheduleType === 'flexible'} onPress={() => { if (durKind === 'multi') setDurKind(null); update({ scheduleType: 'flexible', scheduledAt: null, endAt: null, dailyMinutes: null, ...(durKind === 'multi' ? { durationMinutes: null } : {}) }); }} testID="schedule-flexible" />
          </View>
          {d.scheduleType === 'scheduled' ? <DateTimeSelector value={d.scheduledAt} onChange={(iso) => update(withTotal({ ...d, scheduledAt: iso, endAt: d.endAt && workingDays(iso, d.endAt) < 2 ? null : d.endAt }))} /> : null}
          {errors.schedule ? <Text variant="caption" color={colors.danger}>{errors.schedule}</Text> : null}
          {d.mode === 'remote' && d.scheduleType !== 'scheduled' && durKind !== 'multi' ? (
            <View style={{ gap: spacing.sm }}>
              <Chip label={hasDeadline ? 'Completion deadline: on' : 'Add a completion deadline'} icon="flag-outline" selected={hasDeadline} onPress={() => { setHasDeadline(!hasDeadline); if (hasDeadline) update({ deadline: null }); }} />
              {hasDeadline ? <DateTimeSelector value={d.deadline} onChange={(iso) => update({ deadline: iso })} /> : null}
              {errors.deadline ? <Text variant="caption" color={colors.danger}>{errors.deadline}</Text> : null}
            </View>
          ) : null}
          <View style={{ gap: spacing.sm }}>
            <Text variant="subheading" style={{ marginTop: spacing.md }}>How long will it take?</Text>
            <Text variant="caption">A rough estimate helps people decide.</Text>
            <View style={styles.wrap}>
              {DURATION_KINDS.map((k) => (
                <Chip key={k.id} label={k.label} icon={k.id === 'multi' ? 'calendar-number-outline' : undefined} selected={durKind === k.id} onPress={() => pickKind(k.id)} testID={`duration-kind-${k.id}`} />
              ))}
            </View>
            {durKind === 'hours' ? (
              <View style={styles.wrap}>
                {HOUR_PRESETS.map((m) => (
                  <Chip key={m} label={duration(m)} selected={d.durationMinutes === m} onPress={() => update({ durationMinutes: m })} testID={`duration-${m}`} />
                ))}
              </View>
            ) : null}
            {durKind === 'over8' || durKind === 'custom' ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}>
                  <Input label="Hours" keyboardType="number-pad" value={customDur.h} maxLength={2} onChangeText={(h) => setCustom({ ...customDur, h: h.replace(/\D/g, '') })} placeholder={durKind === 'over8' ? '10' : '0'} testID="duration-hours" />
                </View>
                {durKind === 'custom' ? (
                  <View style={{ flex: 1 }}>
                    <Input label="Minutes" keyboardType="number-pad" value={customDur.m} maxLength={2} onChangeText={(m) => setCustom({ ...customDur, m: m.replace(/\D/g, '') })} placeholder="0" testID="duration-minutes" />
                  </View>
                ) : null}
              </View>
            ) : null}
            {durKind === 'multi' ? (
              <View style={{ gap: spacing.md }}>
                <Notice icon="calendar-number-outline">
                  {d.scheduledAt ? `Starts ${scheduleText({ scheduleType: 'scheduled', scheduledAt: d.scheduledAt, deadline: null, mode: d.mode ?? 'in_person' })}. Choose the last day below.` : 'Choose the first day and start time above (“Specific date and time”), then the last day below.'}
                </Notice>
                {d.scheduledAt ? (
                  <View style={{ gap: spacing.sm }}>
                    <Text variant="label">Last day</Text>
                    <DateTimeSelector value={d.endAt} onChange={(iso) => pickEndDay(iso)} timeRequired={false} days={13} fromDate={new Date(Date.parse(d.scheduledAt) + 86400000).toISOString()} />
                  </View>
                ) : null}
                <View style={{ gap: spacing.sm }}>
                  <Text variant="label">Hours of work per day</Text>
                  <View style={styles.wrap}>
                    {DAILY_PRESETS.map((m) => (
                      <Chip key={m} label={duration(m)} selected={d.dailyMinutes === m} onPress={() => update(withTotal({ ...d, dailyMinutes: m }))} testID={`daily-${m}`} />
                    ))}
                  </View>
                </View>
                <Input label="Scheduling requirements (optional)" value={d.scheduleNotes ?? ''} onChangeText={(t) => update({ scheduleNotes: t })} placeholder="e.g. Mornings only, 08:00–12:00" maxLength={200} testID="post-schedule-notes" />
                {d.endAt && d.scheduledAt && d.dailyMinutes ? (
                  <Card style={{ gap: 2 }}>
                    <KeyValue label="Days" value={String(workingDays(d.scheduledAt, d.endAt))} />
                    <KeyValue label="Per day" value={duration(d.dailyMinutes)} muted />
                    <KeyValue label="Total estimated time" value={duration(workingDays(d.scheduledAt, d.endAt) * d.dailyMinutes)} strong />
                    <Text variant="caption" style={{ marginTop: spacing.xs }}>Your payment (next step) is one total for the whole job, not a daily rate.</Text>
                  </Card>
                ) : null}
              </View>
            ) : null}
            {errors.duration ? <Text variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{errors.duration}</Text> : null}
          </View>
        </View>
      ) : null}

      {step === 4 ? (
        <View style={styles.stepBody}>
          <Text variant="title">How much are you willing to pay?</Text>
          <Input
            label={d.endAt ? 'Total payment for the whole job' : 'Job payment'}
            prefix="€"
            keyboardType="decimal-pad"
            value={priceText}
            onChangeText={(t) => { setPriceText(t); update({ priceCents: parseEuroInput(t) }); }}
            placeholder="40"
            helper={`Minimum ${euro(settings.minJobCents, { compact: true })}. The worker receives the full amount.${d.endAt ? ' This is one total for all the days, not a daily rate.' : ''}`}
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
          {canBonus ? (
            <Card style={{ gap: spacing.sm }} testID="bonus-card">
              <Text variant="subheading">ASAP completion bonus (optional)</Text>
              <Text variant="caption" color={colors.text}>
                Offer a little extra if the job is finished quickly. The job payment above is guaranteed; the bonus is paid only if the worker asks for completion within your time limit. If not, it’s refunded to you (simulated).
              </Text>
              <View style={styles.wrap}>
                <Chip label="No bonus" selected={!hasBonus} onPress={() => { setBonusText(''); update({ bonusCents: null, bonusWindowMinutes: null }); }} testID="bonus-none" />
                <Chip label="Add a bonus" icon="flash-outline" selected={hasBonus} onPress={() => { if (!hasBonus) update({ bonusCents: 0, bonusWindowMinutes: BONUS_WINDOWS.find((w) => w >= (d.durationMinutes ?? 0)) ?? null }); }} testID="bonus-add" />
              </View>
              {hasBonus ? (
                <>
                  <Input
                    label="Bonus amount"
                    prefix="€"
                    keyboardType="decimal-pad"
                    value={bonusText}
                    onChangeText={(t) => { setBonusText(t); update({ bonusCents: parseEuroInput(t) ?? 0 }); }}
                    placeholder="10"
                    helper={d.priceCents ? `Between ${euro(BONUS_MIN_CENTS)} and ${euro(maxBonusCents(d.priceCents))} (up to half the job payment).` : `At least ${euro(BONUS_MIN_CENTS)}.`}
                    testID="bonus-amount"
                  />
                  <Text variant="label">Paid if completed within</Text>
                  <View style={styles.wrap}>
                    {BONUS_WINDOWS.filter((w) => w >= (d.durationMinutes ?? 0)).map((w) => (
                      <Chip key={w} label={bonusWindowText(w)} selected={d.bonusWindowMinutes === w} onPress={() => update({ bonusWindowMinutes: w })} testID={`bonus-window-${w}`} />
                    ))}
                  </View>
                  <Text variant="caption">The clock starts when the booking is paid. What counts is when the worker asks for completion, so a slow confirmation on your side never costs them the bonus.</Text>
                </>
              ) : null}
              {errors.bonus ? <Text variant="caption" color={colors.danger}>{errors.bonus}</Text> : null}
            </Card>
          ) : null}
          {fee ? (
            <Card style={{ gap: 2 }}>
              <Text variant="label" style={{ marginBottom: spacing.xs }}>Estimated cost when you book</Text>
              <KeyValue label="Worker receives" value={euro(fee.workerReceivesCents)} />
              <KeyValue label={`Odd Job booking fee (${settings.bookingFeeBps / 100}%, min ${euro(settings.minBookingFeeCents)})`} value={euro(fee.feeCents)} muted />
              <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.xs }} />
              <KeyValue label="You pay in total" value={euro(fee.totalCents)} strong />
              {feeMax && d.bonusCents ? (
                <>
                  <KeyValue label={`With the ${euro(d.bonusCents)} bonus (secured at booking)`} value={euro(feeMax.totalCents)} muted />
                  <Text variant="caption">If the bonus isn’t earned, the bonus and its share of the fee are refunded (simulated).</Text>
                </>
              ) : null}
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
            <Text variant="caption">{`Estimated duration: ${d.durationMinutes ? jobDurationText({ ...d, durationMinutes: d.durationMinutes }) : '—'}`}</Text>
            {multiDayRange(d) ? <Text variant="caption">{`Multi-day: ${multiDayRange(d)}${d.dailyMinutes ? ` · ${duration(d.durationMinutes ?? 0)} in total` : ''}`}</Text> : null}
            {d.scheduleNotes ? <Text variant="caption">{`Requirements: ${d.scheduleNotes}`}</Text> : null}
          </ReviewBlock>
          <ReviewBlock title="Payment" onEdit={() => goTo(4)}>
            <KeyValue label={d.endAt ? 'Total payment for the whole job' : 'Job payment'} value={d.priceCents ? euro(d.priceCents) : '—'} strong />
            <KeyValue label="Pricing" value={d.pricing === 'fixed' ? 'Fixed price' : 'Negotiable'} muted />
            {hasBonus && d.bonusCents && d.bonusWindowMinutes ? <KeyValue label="ASAP completion bonus" value={`+${euro(d.bonusCents)} within ${bonusWindowText(d.bonusWindowMinutes)}`} /> : null}
            {fee ? <KeyValue label="Estimated booking fee" value={euro((feeMax ?? fee).feeCents)} muted /> : null}
            {fee ? <KeyValue label={feeMax ? 'Estimated total secured at booking' : 'Estimated total you pay'} value={euro((feeMax ?? fee).totalCents)} strong /> : null}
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
  remove: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center' },
  optionCard: { flex: 1, gap: 4, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.selectedSurface },
});
