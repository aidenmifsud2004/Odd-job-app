import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ApplicantCard } from '../../components/ApplicantCard';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, Header, Loading, Notice, Screen, Section, Text, useFeedback } from '../../components/ui';
import { APPLICANT_FILTERS, APPLICANT_SORTS, filterApplicants, sortApplicants, type ApplicantFilter, type ApplicantSort } from '../../domain/applicants';
import { categoryName } from '../../domain/categories';
import { euro } from '../../domain/format';
import { jobDurationText } from '../../domain/duration';
import { scheduleText } from '../../domain/schedule';
import { JOB_STATUS_LABEL } from '../../domain/status';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, spacing } from '../../theme/tokens';

export default function ManageJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { categories, settings } = useApp();
  const fb = useFeedback();
  const [showClosed, setShowClosed] = useState(false);
  const [sort, setSort] = useState<ApplicantSort>('default');
  const [filter, setFilter] = useState<ApplicantFilter>('all');
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload, refreshing, refresh } = useLoad(async () => {
    const job = await backend.getJob(id);
    const applicants = await backend.listApplicants(id);
    return { job, applicants };
  }, [id], { interval: 4000 });

  if (loading && !data) return <Screen header={<Header title="Your job" />}><Loading /></Screen>;
  if (error || !data) return <Screen header={<Header title="Your job" />}><ErrorState message={error ?? 'Not found'} onRetry={reload} /></Screen>;
  const { job, applicants } = data;
  const allActive = applicants.filter((a) => a.status === 'pending' || a.status === 'countered');
  const active = sortApplicants(filterApplicants(allActive, filter), sort);
  const selected = applicants.filter((a) => a.status === 'selected');
  const closed = applicants.filter((a) => !['pending', 'countered', 'selected'].includes(a.status));
  const st = JOB_STATUS_LABEL[job.status];

  const withdraw = async () => {
    const ok = await fb.confirm({ title: 'Withdraw this listing?', message: 'It will be removed from Explore and applicants will be told it’s no longer available.', confirmLabel: 'Withdraw listing', destructive: true });
    if (!ok) return;
    setBusy(true);
    try {
      await backend.withdrawJob(job.id);
      fb.toast('Listing withdrawn');
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const moreDemo = async () => {
    try {
      await backend.demoRequestApplicants(job.id);
      fb.toast('Three demo applicants are on their way', { tone: 'info' });
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  return (
    <Screen header={<Header title="Your job" />} onRefresh={refresh} refreshing={refreshing}>
      <Card style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
          <Badge label={st.label} tone={st.tone} />
          <Text variant="caption">{categoryName(categories, job.categoryId)}</Text>
        </View>
        <Text variant="heading">{job.title}</Text>
        <Text variant="price">{`${euro(job.priceCents)} · ${job.pricing === 'fixed' ? 'Fixed price' : 'Negotiable'}`}</Text>
        <Text variant="caption">{`${jobDurationText(job)} · ${job.mode === 'remote' ? 'Remote' : job.locality} · ${scheduleText(job)}`}</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' }}>
          <Button title="View listing" size="sm" variant="secondary" icon="eye-outline" onPress={() => router.push(`/job/${job.id}`)} />
          {job.status === 'open' ? <Button title="Edit" size="sm" variant="secondary" icon="create-outline" onPress={() => router.push(`/edit-job/${job.id}`)} /> : null}
          {job.status === 'open' ? <Button title="Withdraw" size="sm" variant="danger" loading={busy} onPress={withdraw} /> : null}
        </View>
      </Card>

      {job.booking ? (
        <Notice style={{ marginTop: spacing.lg }} tone="success" icon="calendar-outline">
          <Text variant="bodyStrong">This job is booked</Text>
          <Button title="Open booking" size="sm" variant="ghost" onPress={() => router.push(`/booking/${job.booking!.id}`)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        </Notice>
      ) : null}

      <Section title={`Applications${allActive.length ? ` · ${allActive.length}` : ''}`}>
        {job.status === 'open' ? (
          <Text variant="caption">Take your time — tap anyone to see their full profile and offer. Everyone starts somewhere: “New” means no reviews yet, not a low rating. Booking fee: {settings.bookingFeeBps / 100}% (min {euro(settings.minBookingFeeCents)}).</Text>
        ) : null}
        {allActive.length > 1 ? (
          <View style={{ gap: spacing.sm }}>
            <Text variant="label">Sort</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {APPLICANT_SORTS.map((o) => <Chip key={o.id} label={o.label} selected={sort === o.id} onPress={() => setSort(o.id)} testID={`applicant-sort-${o.id}`} />)}
            </ScrollView>
            <Text variant="label">Show</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {APPLICANT_FILTERS.map((o) => <Chip key={o.id} label={o.label} icon={o.id === 'new' ? 'sparkles-outline' : o.id === 'all' ? undefined : 'star-outline'} selected={filter === o.id} onPress={() => setFilter(o.id)} testID={`applicant-filter-${o.id}`} />)}
            </ScrollView>
            {filter !== 'all' ? <Text variant="caption">{`Showing ${active.length} of ${allActive.length} active applicants.`}</Text> : null}
          </View>
        ) : null}
        {selected.map((a) => <ApplicantCard key={a.id} a={a} jobPriceCents={job.priceCents} onPress={() => router.push(`/application/${a.id}`)} />)}
        {active.map((a) => <ApplicantCard key={a.id} a={a} jobPriceCents={job.priceCents} onPress={() => router.push(`/application/${a.id}`)} />)}
        {allActive.length > 0 && !active.length ? (
          <EmptyState icon="filter-outline" title="No one matches this filter" body="Try a lower rating, or show all applicants." action={<Button title="Show all" variant="secondary" size="sm" onPress={() => setFilter('all')} />} />
        ) : null}
        {!allActive.length && !selected.length ? (
          job.status === 'open' ? (
            <EmptyState icon="hourglass-outline" title="No applications yet" body="You’ll be notified as soon as someone applies. Demo applicants usually arrive within a few seconds." />
          ) : (
            <Text variant="caption">No active applications.</Text>
          )
        ) : null}
        {closed.length ? (
          <>
            <Button title={showClosed ? 'Hide closed applications' : `Show ${closed.length} closed application${closed.length > 1 ? 's' : ''}`} variant="ghost" size="sm" onPress={() => setShowClosed(!showClosed)} />
            {showClosed ? closed.map((a) => <ApplicantCard key={a.id} a={a} jobPriceCents={job.priceCents} onPress={() => router.push(`/application/${a.id}`)} />) : null}
          </>
        ) : null}
      </Section>

      {job.status === 'open' && settings.betaToolsEnabled ? (
        <Section title="Beta testing">
          <Button title="Generate three more demo applicants" icon="people-outline" variant="outline" onPress={moreDemo} />
          <Text variant="caption" color={colors.textSecondary}>Demo applicants are fictional and labelled “Demo”. They never block real applicants.</Text>
        </Section>
      ) : null}
    </Screen>
  );
}
