import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { PersonRow } from '../../components/PersonRow';
import { BonusInfo } from '../../components/BonusInfo';
import { ReviewList } from '../../components/ReviewList';
import { jobCoverUri } from '../../domain/jobImages';
import { Badge, Button, Card, ErrorState, Header, IconButton, InfoRow, Loading, Notice, Screen, Section, SmartImage, Text, useFeedback } from '../../components/ui';
import { categoryName } from '../../domain/categories';
import { euro, timeAgo } from '../../domain/format';
import { scheduleText } from '../../domain/schedule';
import { jobDurationLong } from '../../domain/duration';
import { APPLICATION_STATUS_LABEL, JOB_STATUS_LABEL } from '../../domain/status';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { useApp } from '../../state/AppProvider';
import { useLoad } from '../../state/useLoad';
import { colors, radius, spacing } from '../../theme/tokens';

export default function JobDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { categories } = useApp();
  const fb = useFeedback();
  const { data: job, loading, error, reload } = useLoad(() => backend.getJob(id), [id]);

  if (loading && !job) return <Screen header={<Header />}><Loading /></Screen>;
  if (error || !job) return <Screen header={<Header />}><ErrorState message={error ?? 'This job is no longer available.'} onRetry={reload} /></Screen>;

  const app = job.myApplication;
  const activeApp = app && (app.status === 'pending' || app.status === 'countered');
  const report = async () => {
    const reason = await fb.prompt({ title: 'Report this job', message: 'Tell us briefly what’s wrong. Our team will review it.', confirmLabel: 'Send report', input: { label: 'Reason', placeholder: 'e.g. unsafe or inappropriate task' } });
    if (!reason) return;
    try {
      await backend.report('job', job.id, reason);
      fb.toast('Thanks — we’ll take a look.');
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };
  const withdraw = async () => {
    if (!app) return;
    try {
      await backend.withdrawApplication(app.id);
      fb.toast('Application withdrawn');
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  let footer: React.ReactNode = null;
  if (job.isOwner) {
    footer = <Button title="Manage this job" icon="settings-outline" size="lg" full onPress={() => router.push(`/manage/${job.id}`)} />;
  } else if (job.booking) {
    footer = <Button title="View booking" icon="calendar-outline" size="lg" full onPress={() => router.push(`/booking/${job.booking!.id}`)} />;
  } else if (activeApp) {
    footer = (
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button title="Withdraw" variant="outline" onPress={withdraw} style={{ flex: 1 }} testID="withdraw-application" />
        <Button title={app!.status === 'countered' ? 'Review counteroffer' : 'View application'} onPress={() => router.push(`/application/${app!.id}`)} style={{ flex: 2 }} />
      </View>
    );
  } else if (job.status === 'open') {
    footer = <Button title={app && app.status === 'outdated' ? 'Apply again' : 'Apply'} size="lg" full onPress={() => router.push(`/apply/${job.id}`)} testID="apply-button" />;
  }

  return (
    <Screen
      header={<Header title="Job details" right={!job.isOwner ? <IconButton icon="flag-outline" label="Report job" onPress={report} /> : null} />}
      footer={footer}
    >
      <SmartImage
        uri={jobCoverUri({ coverPhotoUrl: job.photos[0]?.url ?? null, categoryId: job.categoryId })}
        style={styles.hero}
        label={job.photos.length ? 'Job photo' : `${categoryName(categories, job.categoryId)} illustration`}
      />
      <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Badge label={categoryName(categories, job.categoryId)} tone="primary" />
          {job.scheduleType === 'asap' ? <Badge label="ASAP" tone="warning" icon="flash-outline" /> : null}
          {job.endAt ? <Badge label="Multi-day" tone="primary" icon="calendar-number-outline" /> : null}
          {job.status !== 'open' ? <Badge label={JOB_STATUS_LABEL[job.status].label} tone={JOB_STATUS_LABEL[job.status].tone} /> : null}
          {job.isDemo ? <Badge label="Demo listing" tone="muted" /> : null}
        </View>
        <Text variant="title">{job.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <Text variant="priceLarge">{euro(job.priceCents)}</Text>
          <Text variant="label">{job.pricing === 'fixed' ? 'Fixed price' : 'Negotiable · offers welcome'}</Text>
        </View>
        {job.endAt ? <Text variant="caption" color={colors.text}>One total payment for the whole multi-day job, not a daily rate.</Text> : null}
        {job.bonusCents && job.bonusWindowMinutes ? (
          <BonusInfo priceCents={job.priceCents} bonusCents={job.bonusCents} windowMinutes={job.bonusWindowMinutes} viewer={job.isOwner ? 'customer' : 'worker'} style={{ marginTop: spacing.sm }} />
        ) : null}
        {job.publishedAt ? <Text variant="caption">{`Posted ${timeAgo(job.publishedAt)}`}</Text> : null}
      </View>

      {app && !job.isOwner ? (
        <Notice style={{ marginTop: spacing.lg }} tone={app.status === 'selected' ? 'success' : app.status === 'countered' || app.status === 'outdated' ? 'warning' : 'primary'} icon="document-text-outline">
          <Text variant="bodyStrong">{`Your application: ${APPLICATION_STATUS_LABEL[app.status].label}`}</Text>
          <Text variant="caption" color={colors.text}>
            {app.status === 'outdated' ? 'The customer changed the job after you applied. Review the details and apply again if you’re still interested.' : `Amount: ${euro(app.amountCents)}`}
          </Text>
        </Notice>
      ) : null}

      {job.photos.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: spacing.lg }} contentContainerStyle={{ gap: spacing.sm }}>
          {job.photos.slice(1).map((p) => (
            <SmartImage key={p.id} uri={p.url} style={styles.photo} label="Job photo" />
          ))}
        </ScrollView>
      ) : null}

      <Section title="About the job">
        <Text variant="body">{job.description}</Text>
      </Section>

      <Card style={{ marginTop: spacing.lg, paddingVertical: spacing.xs }}>
        <InfoRow icon="time-outline" label="Estimated duration" value={jobDurationLong(job)} />
        {job.scheduleNotes ? <InfoRow icon="list-outline" label="Scheduling requirements" value={job.scheduleNotes} /> : null}
        <InfoRow icon="calendar-outline" label="When" value={scheduleText(job)} />
        <InfoRow
          icon={job.mode === 'remote' ? 'laptop-outline' : 'location-outline'}
          label={job.mode === 'remote' ? 'Where' : 'Locality'}
          value={job.mode === 'remote' ? 'Remote — can be done from anywhere' : (job.locality ?? '')}
          last={!job.address && job.mode !== 'in_person'}
        />
        {job.mode === 'in_person' ? (
          <InfoRow icon="home-outline" label="Exact address" value={job.address ?? 'Shared with the selected worker after booking'} last />
        ) : null}
      </Card>

      <Section title="Posted by">
        <Card>
          <PersonRow person={job.customer} role="customer" onPress={() => router.push(`/user/${job.customer.id}`)} />
        </Card>
      </Section>

      <Section title="What workers say about this customer">
        <ReviewList reviews={job.customerReviews} empty="This customer hasn’t been reviewed yet." />
      </Section>

      <Notice style={{ marginTop: spacing.xl }} icon="shield-checkmark-outline">
        When you’re booked, the customer’s payment is secured before you start and released when the job is complete. (Simulated during the beta.)
      </Notice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Large picture at the top: the first job photo, or the category illustration.
  hero: { width: '100%', aspectRatio: 4 / 3, maxHeight: 280, borderRadius: radius.lg },
  photo: { width: 220, height: 160, borderRadius: radius.lg },
});
