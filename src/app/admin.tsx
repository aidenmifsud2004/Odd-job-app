import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, Card, Chip, Divider, ErrorState, Header, Input, KeyValue, Loading, Notice, Screen, Section, SegmentedControl, Text, useFeedback } from '../components/ui';
import { dateShort, dateTime, euro } from '../domain/format';
import { parseEuroInput } from '../domain/pricing';
import { REVIEW_DISPUTE_REASONS, REVIEW_DISPUTE_STATUS } from '../domain/reviewTags';
import { BOOKING_STATUS_LABEL, JOB_STATUS_LABEL } from '../domain/status';
import { backend } from '../services/backend';
import { friendlyError } from '../services/backend/errors';
import { useApp } from '../state/AppProvider';
import { useLoad } from '../state/useLoad';
import { colors, spacing } from '../theme/tokens';

type Tab = 'overview' | 'jobs' | 'disputes' | 'settings';

export default function Admin() {
  const { refreshReference } = useApp();
  const fb = useFeedback();
  const [tab, setTab] = useState<Tab>('overview');
  const { data, loading, error, reload } = useLoad(() => backend.adminOverview(), []);
  const [fee, setFee] = useState<{ pct: string; min: string; minJob: string } | null>(null);

  if (loading && !data) return <Screen header={<Header title="Founder admin" />}><Loading /></Screen>;
  if (error || !data) return <Screen header={<Header title="Founder admin" />}><ErrorState message={error ?? ''} onRetry={reload} /></Screen>;
  const f = fee ?? { pct: String(data.settings.bookingFeeBps / 100), min: (data.settings.minBookingFeeCents / 100).toFixed(2), minJob: (data.settings.minJobCents / 100).toFixed(0) };

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      fb.toast(msg);
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  const resolve = async (id: string, outcome: 'refund' | 'release' | 'settlement', amount: number) => {
    let worker: number | null = null;
    if (outcome === 'settlement') {
      const v = await fb.prompt({ title: 'Settlement', message: `How much of ${euro(amount)} should the worker receive? The rest is refunded to the customer.`, confirmLabel: 'Next', input: { label: 'Amount to worker (€)', minLength: 1 } });
      if (v == null) return;
      worker = parseEuroInput(v);
      if (worker == null) return fb.toast('Enter a valid amount', { tone: 'error' });
    }
    const note = await fb.prompt({ title: 'Record the decision', message: 'This note is shown to both parties and kept in the audit log.', confirmLabel: 'Resolve dispute', input: { label: 'Note' } });
    if (!note) return;
    run(() => backend.adminResolveDispute(id, outcome, worker, note), 'Dispute resolved');
  };

  const decideReview = async (id: string, action: 'keep' | 'amend' | 'remove') => {
    let amended: string | null = null;
    if (action === 'amend') {
      amended = await fb.prompt({ title: 'Edit the review', message: 'Enter the corrected review text. The reviewer’s rating stays the same.', confirmLabel: 'Next', input: { label: 'New review text', minLength: 1 } });
      if (amended == null) return;
    }
    const note = await fb.prompt({
      title: action === 'keep' ? 'Keep the review?' : action === 'amend' ? 'Save the edited review?' : 'Remove the review?',
      message: 'Your note is shown to the person who raised the dispute and kept in the audit log.',
      confirmLabel: action === 'keep' ? 'Keep review' : action === 'amend' ? 'Save edit' : 'Remove review',
      destructive: action === 'remove',
      input: { label: 'Note', minLength: 3 },
    });
    if (!note) return;
    run(() => backend.adminReviewDispute(id, action, note, amended), 'Decision recorded');
  };

  const decideBonus = async (id: string, outcome: 'pay' | 'refund') => {
    const note = await fb.prompt({
      title: outcome === 'pay' ? 'Pay the bonus to the worker?' : 'Refund the bonus to the customer?',
      message: 'Your note is shown to both people and kept in the audit log. All amounts are simulated.',
      confirmLabel: outcome === 'pay' ? 'Pay bonus' : 'Refund bonus',
      input: { label: 'Note', minLength: 3 },
    });
    if (!note) return;
    run(() => backend.adminResolveBonus(id, outcome, note), 'Bonus decision recorded');
  };

  return (
    <Screen header={<Header title="Founder admin" />}>
      <SegmentedControl options={[{ value: 'overview', label: 'Overview' }, { value: 'jobs', label: 'Jobs' }, { value: 'disputes', label: `Disputes` }, { value: 'settings', label: 'Settings' }]} value={tab} onChange={setTab} />

      {tab === 'overview' ? (
        <>
          <Notice style={{ marginTop: spacing.lg }} tone="warning" icon="flask-outline">All figures below are simulated beta transactions — not real revenue.</Notice>
          <Card style={{ marginTop: spacing.lg, gap: 2 }}>
            <KeyValue label="Registered testers" value={String(data.testers.length)} />
            <KeyValue label="Jobs (excluding drafts)" value={String(data.jobs.length)} />
            <KeyValue label="Applications" value={String(data.applicationsCount)} />
            <KeyValue label="Bookings" value={String(data.bookings.length)} />
            <KeyValue label="Completed bookings" value={String(data.bookings.filter((b) => b.status === 'completed').length)} />
            <KeyValue label="Open disputes" value={String(data.disputes.filter((d) => d.status === 'open').length)} />
            <KeyValue label="Reports" value={String(data.reports.length)} />
            <Divider style={{ marginVertical: spacing.sm }} />
            <KeyValue label="Simulated booking fees collected" value={euro(data.simulatedFeesCollectedCents)} strong />
            <KeyValue label="Demo jobs / applications / bookings" value={`${data.demoCounts.demoJobs} / ${data.demoCounts.demoApplications} / ${data.demoCounts.demoBookings}`} muted />
          </Card>
          <Section title="Testers">
            {data.testers.map((t) => (
              <Card key={t.id} style={{ gap: 2 }}>
                <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{t.name}</Text>
                  {t.isAdmin ? <Badge label="Founder" tone="primary" small /> : null}
                </View>
                <Text variant="caption">{`${t.email ?? '—'} · joined ${dateShort(t.createdAt)}`}</Text>
              </Card>
            ))}
          </Section>
          <Section title="Simulated transactions">
            {data.payments.length ? data.payments.slice().reverse().slice(0, 30).map((p) => (
              <Card key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{p.jobTitle}</Text>
                  <Text variant="caption">{`${euro(p.amountCents)} + ${euro(p.feeCents)} fee · ${dateShort(p.createdAt)}`}</Text>
                </View>
                <Badge label={p.status} tone={p.status === 'succeeded' ? 'success' : p.status === 'failed' ? 'danger' : 'muted'} small />
              </Card>
            )) : <Text variant="caption">No transactions yet.</Text>}
          </Section>
          <Section title="Reports">
            {data.reports.length ? data.reports.map((r) => (
              <Card key={r.id} style={{ gap: spacing.xs }}>
                <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{r.kind === 'safety' ? `Safety report by ${r.reporterName}` : `${r.targetType} reported by ${r.reporterName}`}</Text>
                  {r.kind === 'safety' ? <Badge label="Safety" tone="danger" small /> : null}
                  <Badge label={r.status === 'open' ? 'Open' : 'Closed'} tone={r.status === 'open' ? 'warning' : 'muted'} small />
                </View>
                <Text variant="caption">{`${r.reason} · ${dateTime(r.createdAt)}`}</Text>
                {r.status === 'open' ? (
                  <Button
                    title="Close report"
                    size="sm"
                    variant="outline"
                    style={{ alignSelf: 'flex-start' }}
                    onPress={async () => {
                      const note = await fb.prompt({ title: 'Close this report?', message: 'Record what was done. The note is kept in the audit log.', confirmLabel: 'Close report', input: { label: 'Note', minLength: 3 } });
                      if (note) run(() => backend.adminCloseReport(r.id, note), 'Report closed');
                    }}
                  />
                ) : null}
              </Card>
            )) : <Text variant="caption">No reports.</Text>}
          </Section>
        </>
      ) : null}

      {tab === 'jobs' ? (
        <Section title="All listings">
          {data.jobs.map((j) => (
            <Card key={j.id} style={{ gap: spacing.xs }}>
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{j.title}</Text>
                {j.isDemo ? <Badge label="Demo" tone="muted" small /> : null}
                <Badge label={JOB_STATUS_LABEL[j.status].label} tone={JOB_STATUS_LABEL[j.status].tone} small />
              </View>
              <Text variant="caption">{`${j.customerName} · ${euro(j.priceCents)}`}</Text>
              {j.status === 'open' ? <Button title="Remove listing" variant="danger" size="sm" onPress={() => run(() => backend.adminSetJobDisabled(j.id, true), 'Listing removed')} style={{ alignSelf: 'flex-start' }} /> : null}
              {j.status === 'disabled' ? <Button title="Restore listing" variant="outline" size="sm" onPress={() => run(() => backend.adminSetJobDisabled(j.id, false), 'Listing restored')} style={{ alignSelf: 'flex-start' }} /> : null}
            </Card>
          ))}
          <Text variant="label" style={{ marginTop: spacing.lg }}>Bookings</Text>
          {data.bookings.map((b) => (
            <Card key={b.id} style={{ gap: 2 }}>
              <Text variant="bodyStrong" numberOfLines={1}>{b.jobTitle}</Text>
              <Text variant="caption">{`${b.customerName} → ${b.workerName} · ${euro(b.totalCents)}`}</Text>
              <Badge label={BOOKING_STATUS_LABEL[b.status].label} tone={BOOKING_STATUS_LABEL[b.status].tone} small />
            </Card>
          ))}
        </Section>
      ) : null}

      {tab === 'disputes' ? (
        <Section title="Disputes">
          {data.disputes.length ? data.disputes.map((d) => (
            <Card key={d.id} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>{d.jobTitle}</Text>
                <Badge label={d.status === 'open' ? 'Open' : `Resolved: ${d.resolution}`} tone={d.status === 'open' ? 'danger' : 'neutral'} small />
              </View>
              <Text variant="caption">{`Raised by ${d.raisedByName} · ${d.reason} · ${euro(d.amountCents)}`}</Text>
              {d.description ? <Text variant="body">{d.description}</Text> : null}
              {d.status === 'open' ? (
                <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                  <Button title="Refund customer" size="sm" variant="outline" onPress={() => resolve(d.id, 'refund', d.amountCents)} />
                  <Button title="Release to worker" size="sm" variant="outline" onPress={() => resolve(d.id, 'release', d.amountCents)} />
                  <Button title="Settlement" size="sm" variant="outline" onPress={() => resolve(d.id, 'settlement', d.amountCents)} />
                </View>
              ) : d.resolutionNote ? <Text variant="caption">{d.resolutionNote}</Text> : null}
            </Card>
          )) : <Text variant="caption">No disputes.</Text>}
        </Section>
      ) : null}

      {tab === 'disputes' ? (
        <>
        <Section title="Bonus disputes">
          {data.bookings.filter((b) => b.bonusStatus === 'disputed').length ? data.bookings.filter((b) => b.bonusStatus === 'disputed').map((b) => (
            <Card key={b.id} style={{ gap: spacing.sm }} testID="admin-bonus-dispute">
              <Text variant="bodyStrong">{b.jobTitle}</Text>
              <Text variant="caption">{`${b.workerName} disputes the withheld ${euro(b.bonusCents)} ASAP bonus from ${b.customerName}.`}</Text>
              <Text variant="caption">{`Deadline ${b.bonusDeadline ? dateTime(b.bonusDeadline) : '—'} · completion requested ${b.completionRequestedAt ? dateTime(b.completionRequestedAt) : '—'}`}</Text>
              {b.bonusDisputeReason ? <Text variant="body">{`“${b.bonusDisputeReason}”`}</Text> : null}
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                <Button title="Pay bonus" size="sm" variant="outline" onPress={() => decideBonus(b.id, 'pay')} testID="admin-bonus-pay" />
                <Button title="Refund bonus" size="sm" variant="outline" onPress={() => decideBonus(b.id, 'refund')} testID="admin-bonus-refund" />
              </View>
            </Card>
          )) : <Text variant="caption">No bonus disputes.</Text>}
        </Section>
        <Section title="Review disputes">
          {data.reviewDisputes.length ? data.reviewDisputes.map((d) => (
            <Card key={d.id} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>{d.jobTitle}</Text>
                {d.simulated ? <Badge label="Simulated" tone="muted" small /> : null}
                <Badge label={REVIEW_DISPUTE_STATUS[d.status].label} tone={REVIEW_DISPUTE_STATUS[d.status].tone} small />
              </View>
              <Text variant="caption">{`${d.raisedByName} disputes ${d.reviewerName}’s ${d.reviewRating}-star review · ${REVIEW_DISPUTE_REASONS.find((x) => x.id === d.reason)?.label ?? d.reason}`}</Text>
              <Text variant="body">{d.reviewRemoved ? '(review removed)' : d.reviewBody ? `“${d.reviewBody}”` : '(no written comment)'}</Text>
              <Text variant="caption">{`Explanation: ${d.explanation}`}</Text>
              {d.status === 'submitted' || d.status === 'under_review' ? (
                <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                  {d.status === 'submitted' ? <Button title="Start review" size="sm" variant="outline" onPress={() => run(() => backend.adminReviewDispute(d.id, 'start', '', null), 'Marked under review')} /> : null}
                  <Button title="Keep review" size="sm" variant="outline" onPress={() => decideReview(d.id, 'keep')} />
                  <Button title="Edit review" size="sm" variant="outline" onPress={() => decideReview(d.id, 'amend')} />
                  <Button title="Remove review" size="sm" variant="danger" onPress={() => decideReview(d.id, 'remove')} />
                </View>
              ) : d.adminNote ? <Text variant="caption">{d.adminNote}</Text> : null}
            </Card>
          )) : <Text variant="caption">No review disputes.</Text>}
        </Section>
        </>
      ) : null}

      {tab === 'settings' ? (
        <>
          <Section title="Booking fee">
            <Card style={{ gap: spacing.md }}>
              <Input label="Booking fee (%)" keyboardType="decimal-pad" value={f.pct} onChangeText={(t) => setFee({ ...f, pct: t })} />
              <Input label="Minimum booking fee (€)" keyboardType="decimal-pad" value={f.min} onChangeText={(t) => setFee({ ...f, min: t })} />
              <Input label="Minimum job payment (€)" keyboardType="decimal-pad" value={f.minJob} onChangeText={(t) => setFee({ ...f, minJob: t })} />
              <Button
                title="Save fees"
                onPress={() => {
                  const bps = Math.round(parseFloat(f.pct.replace(',', '.')) * 100);
                  const min = parseEuroInput(f.min);
                  const minJob = parseEuroInput(f.minJob);
                  if (!Number.isFinite(bps) || min == null || minJob == null) return fb.toast('Check the values', { tone: 'error' });
                  run(async () => {
                    await backend.adminUpdateSettings({ bookingFeeBps: bps, minBookingFeeCents: min, minJobCents: minJob });
                    await refreshReference();
                  }, 'Fees updated');
                }}
              />
              <Text variant="caption">Changes apply to new checkouts. Confirmed bookings keep the fee they were booked with.</Text>
            </Card>
          </Section>
          <Section title="Beta tools for testers">
            <Chip
              label={data.settings.betaToolsEnabled ? 'Beta tools: on' : 'Beta tools: off'}
              selected={data.settings.betaToolsEnabled}
              onPress={() => run(async () => { await backend.adminUpdateSettings({ betaToolsEnabled: !data.settings.betaToolsEnabled }); await refreshReference(); }, 'Updated')}
            />
          </Section>
          <Section title="Categories">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {data.categories.map((c) => (
                <Chip key={c.id} label={c.name} icon={c.enabled ? 'checkmark' : 'close'} selected={c.enabled} onPress={() => run(async () => { await backend.adminSetCategory({ ...c, enabled: !c.enabled }); await refreshReference(); }, c.enabled ? 'Category disabled' : 'Category enabled')} />
              ))}
            </View>
            <Text variant="caption" color={colors.textSecondary}>Tap to enable or disable. Disabled categories can’t be chosen for new jobs.</Text>
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
