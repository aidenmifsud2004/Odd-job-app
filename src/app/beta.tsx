import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Header, Loading, Notice, Screen, Section, Text, useFeedback } from '../components/ui';
import { backend, isLocalMode } from '../services/backend';
import { friendlyError } from '../services/backend/errors';
import { buildDemoJobSeeds, simulateCompletionRequest } from '../services/demo/simulator';
import { useNow } from '../hooks/useNow';
import { useApp } from '../state/AppProvider';
import { useLoad } from '../state/useLoad';
import { colors, spacing } from '../theme/tokens';

export default function BetaTools() {
  const { settings } = useApp();
  const now = useNow();
  const fb = useFeedback();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, reload } = useLoad(async () => {
    const [hiring, working, demo] = await Promise.all([backend.listHiring(), backend.listWorking(), backend.demoState()]);
    const bookings = [
      ...hiring.filter((h) => h.booking).map((h) => ({ b: h.booking!, title: h.job.title, role: 'customer' as const })),
      ...working.filter((w) => w.booking).map((w) => ({ b: w.booking!, title: w.job.title, role: 'worker' as const })),
    ];
    return { openJobs: hiring.filter((h) => h.job.status === 'open'), bookings, demo };
  }, []);

  const run = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try {
      await fn();
      fb.toast(msg);
      reload();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  if (!settings.betaToolsEnabled) {
    return <Screen header={<Header title="Beta testing tools" />}><Notice>Beta tools are currently switched off by the founder.</Notice></Screen>;
  }
  if (!data) return <Screen header={<Header title="Beta testing tools" />}><Loading /></Screen>;

  const demoWorkerBookings = data.demo.bookings.filter((b) => b.demoRole === 'worker' && b.status === 'confirmed');
  const countdowns = data.bookings.filter((x) => x.b.status === 'completion_requested');
  const reviewWindows = data.bookings.filter((x) => x.b.status === 'completed' && x.b.reviewDeadline && Date.parse(x.b.reviewDeadline) > now.getTime());

  return (
    <Screen header={<Header title="Beta testing tools" />}>
      <Notice icon="flask-outline">
        These tools exist only for testing. They affect only your own demo data and your own bookings — never anyone else’s. All payments are simulated.
      </Notice>

      <Section title="Demo jobs">
        <Text variant="caption">Every new account gets three generated demo jobs from fictional customers. You can also tap the refresh button next to “Explore” for three more. Apply to one to try the worker side: the demo customer will respond, book you, pay, message and confirm completion.</Text>
        <Button title="Generate three new demo jobs" icon="sparkles-outline" variant="secondary" loading={busy === 'jobs'} onPress={() => run('jobs', async () => { const shown = (await backend.listMarketplace()).filter((j) => j.isDemo).map((j) => j.title); return backend.demoSeedJobs(buildDemoJobSeeds(new Date(), Math.random, shown)); }, 'Three demo jobs added to Explore')} testID="gen-demo-jobs" />
      </Section>

      <Section title="Simulated applicants">
        <Text variant="caption">Three demo applicants apply automatically to every job you publish. You can ask for three more on any open job.</Text>
        {data.openJobs.length ? (
          data.openJobs.map((h) => (
            <Card key={h.job.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{h.job.title}</Text>
              <Button title="+3 applicants" size="sm" variant="outline" loading={busy === `apps-${h.job.id}`} onPress={() => run(`apps-${h.job.id}`, () => backend.demoRequestApplicants(h.job.id), 'Demo applicants on their way')} />
            </Card>
          ))
        ) : (
          <Button title="Post a job first" variant="ghost" onPress={() => router.push('/post-job')} />
        )}
      </Section>

      <Section title="Payments">
        <Text variant="caption">At checkout, tick “Simulate a failed payment” to test a declined payment. Leave it unticked for a successful one. A failed payment never books the job.</Text>
      </Section>

      <Section title="Completion and time">
        {demoWorkerBookings.map((b) => (
          <Card key={b.id} style={{ gap: spacing.sm }}>
            <Text variant="bodyStrong">{b.jobTitle}</Text>
            <Button title="Simulate a completion request from the demo worker" size="sm" variant="outline" loading={busy === `cr-${b.id}`} onPress={() => run(`cr-${b.id}`, () => simulateCompletionRequest(backend, b.id), 'Completion requested')} />
          </Card>
        ))}
        {countdowns.map((x) => (
          <Card key={x.b.id} style={{ gap: spacing.sm }}>
            <Text variant="bodyStrong">{x.title}</Text>
            <Text variant="caption">48-hour completion countdown running</Text>
            <Button title="Skip the 48 hours now" size="sm" variant="outline" icon="play-forward-outline" loading={busy === `48-${x.b.id}`} onPress={() => run(`48-${x.b.id}`, () => backend.devAdvanceCompletion(x.b.id), 'Payment auto-released')} />
          </Card>
        ))}
        {reviewWindows.map((x) => (
          <Card key={x.b.id} style={{ gap: spacing.sm }}>
            <Text variant="bodyStrong">{x.title}</Text>
            <Text variant="caption">7-day review window open</Text>
            <Button title="Skip to the end of the review window" size="sm" variant="outline" icon="play-forward-outline" loading={busy === `7-${x.b.id}`} onPress={() => run(`7-${x.b.id}`, () => backend.devAdvanceReviews(x.b.id), 'Review window closed')} />
          </Card>
        ))}
        {!demoWorkerBookings.length && !countdowns.length && !reviewWindows.length ? <Text variant="caption">Nothing to fast-forward right now. Shortcuts appear here when you have bookings with a countdown or an open review window.</Text> : null}
      </Section>

      <Section title="Reset">
        <Text variant="caption">Removes your demo jobs and every interaction with demo users, then gives you three fresh demo jobs. Interactions with real testers are kept.</Text>
        <Button
          title="Reset my demo data"
          variant="danger"
          loading={busy === 'reset'}
          onPress={async () => {
            if (await fb.confirm({ title: 'Reset your demo data?', message: 'Your real jobs and interactions with other testers are not affected.', confirmLabel: 'Reset', destructive: true }))
              run('reset', () => backend.demoReset(), 'Demo data reset');
          }}
          testID="reset-demo"
        />
      </Section>
      <Text variant="caption" align="center" color={colors.textMuted} style={{ marginTop: spacing.xl }}>{isLocalMode ? 'Demo mode (this device only)' : 'Shared beta'}</Text>
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}
