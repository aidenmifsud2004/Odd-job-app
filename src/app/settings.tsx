import { APP_LABEL, APP_VERSION } from '../version';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Card, Divider, Header, Icon, ListRow, Notice, Screen, Section, Text, useFeedback } from '../components/ui';
import { backend, isLocalMode } from '../services/backend';
import { friendlyError } from '../services/backend/errors';
import { LocalBackend } from '../services/backend/local/LocalBackend';
import { useApp } from '../state/AppProvider';
import { PREF_GROUPS, loadPrefs, savePrefs } from '../state/notificationPrefs';
import { TEXT_SIZE_OPTIONS, THEME_OPTIONS } from '../theme/palettes';
import { appearance, colors, spacing } from '../theme/tokens';

export default function Settings() {
  const { session, profile } = useApp();
  const fb = useFeedback();
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    loadPrefs().then(setPrefs);
  }, []);

  const toggle = async (k: string) => {
    const next = { ...prefs, [k]: prefs[k] === false };
    setPrefs(next);
    await savePrefs(next);
  };

  const logout = async () => {
    if (!(await fb.confirm({ title: 'Log out?', confirmLabel: 'Log out' }))) return;
    await backend.signOut();
  };
  const deleteAccount = async () => {
    const ok = await fb.confirm({
      title: 'Delete your account?',
      message: 'Your profile will be anonymised, open listings withdrawn and pending applications cancelled. Past bookings and reviews stay in other people’s history. This can’t be undone.',
      confirmLabel: 'Delete account',
      destructive: true,
    });
    if (!ok) return;
    try {
      await backend.requestAccountDeletion();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    }
  };

  return (
    <Screen header={<Header title="Settings" />} padded={false}>
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Section title="Account">
          <Card padded={false}>
            <ListRow icon="mail-outline" title={session?.email ?? ''} subtitle={isLocalMode ? 'Demo mode · stored on this device' : 'Shared beta account'} />
            <Divider />
            <ListRow icon="person-outline" title="Edit profile" onPress={() => router.push('/profile-edit')} />
          </Card>
        </Section>

        <Section title="Appearance & accessibility">
          <Card padded={false}>
            <ListRow icon="color-palette-outline" title="Appearance" subtitle={`${THEME_OPTIONS.find((o) => o.id === appearance.prefs.theme)?.name ?? 'Classic lavender'} theme`} onPress={() => router.push('/appearance')} testID="open-appearance" />
            <Divider />
            <ListRow icon="text-outline" title="Text size" subtitle={TEXT_SIZE_OPTIONS.find((o) => o.id === appearance.prefs.textSize)?.name ?? 'Standard'} onPress={() => router.push('/appearance')} testID="open-text-size" />
          </Card>
        </Section>

        <Section title="Notifications">
          <Card padded={false}>
            {PREF_GROUPS.map((g, i) => (
              <View key={g.key}>
                {i ? <Divider /> : null}
                <Pressable onPress={() => toggle(g.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 52 }} accessibilityRole="switch" accessibilityState={{ checked: prefs[g.key] !== false }}>
                  <Text variant="body" style={{ flex: 1 }}>{g.label}</Text>
                  <Icon name={prefs[g.key] !== false ? 'toggle' : 'toggle-outline'} size={34} color={prefs[g.key] !== false ? colors.primary : colors.textMuted} />
                </Pressable>
              </View>
            ))}
          </Card>
          <Text variant="caption">In-app notifications only during the beta. Push notifications will come later.</Text>
        </Section>

        <Section title="Beta">
          <Card padded={false}>
            <ListRow icon="flask-outline" title="Beta testing tools" subtitle="Demo jobs, simulated users and time shortcuts" onPress={() => router.push('/beta')} testID="open-beta" />
            {profile?.isAdmin ? (
              <>
                <Divider />
                <ListRow icon="shield-outline" title="Founder admin" subtitle="Testers, bookings, disputes, fees" onPress={() => router.push('/admin')} testID="open-admin" />
              </>
            ) : null}
            <Divider />
            <Info open={open} onToggle={(k) => setOpen(open === k ? null : k)} k="beta" title="About the beta" icon="information-circle-outline">
              Odd Job is in private testing. All payments, fees, refunds and payouts are simulated — no real money moves and no card details are collected. Listings marked “Demo” and people labelled “Demo” are fictional and generated so you can try every part of the app on your own. Please keep jobs to everyday, low-risk tasks — no electrical, gas or plumbing work, work at height, childcare or care work, driving people, or anything that needs a licence.
            </Info>
            <Divider />
            <Info open={open} onToggle={(k) => setOpen(open === k ? null : k)} k="privacy" title="Privacy" icon="lock-closed-outline">
              We only ask for your name, email and password. Phone, photo and locality are optional. Exact job addresses are shared only with the booked worker after payment. Location is used once, only when you ask to sort nearby jobs, and is never tracked or stored. Please use fictional addresses while testing.
            </Info>
            <Divider />
<ListRow icon="help-buoy-outline" title="Help centre" subtitle="Searchable answers about jobs, payments, reviews and safety" onPress={() => router.push('/help')} testID="open-help" />
            <Divider />
            <Info open={open} onToggle={(k) => setOpen(open === k ? null : k)} k="support" title="Feedback and support" icon="chatbox-ellipses-outline">
              Found a bug or have feedback? Send it to the person who invited you to the beta, with a screenshot if you can. For problems with a booking, raise a dispute from the booking screen. For anything that affects your safety, use the Safety button on the booking.
            </Info>
          </Card>
        </Section>

        <Section title="">
          <Card padded={false}>
            <ListRow icon="log-out-outline" title="Log out" onPress={logout} testID="logout" />
            <Divider />
            <ListRow icon="trash-outline" title="Delete account" danger onPress={deleteAccount} />
            {isLocalMode ? (
              <>
                <Divider />
                <ListRow
                  icon="refresh-outline"
                  title="Erase all demo-mode data on this device"
                  danger
                  onPress={async () => {
                    if (await fb.confirm({ title: 'Erase everything on this device?', message: 'Removes every local account and all local data.', confirmLabel: 'Erase', destructive: true })) {
                      await (backend as LocalBackend).wipeDevice();
                    }
                  }}
                />
              </>
            ) : null}
          </Card>
        </Section>
        {isLocalMode ? (
          <Notice style={{ marginTop: spacing.lg }} icon="phone-portrait-outline">
            You’re in demo mode: data stays on this device. To test with friends on their own phones, the shared beta backend needs to be set up (see README).
          </Notice>
        ) : null}
        <Text variant="caption" align="center" style={{ marginTop: spacing.xl }}>{`Odd Job · private ${APP_LABEL} · v${APP_VERSION}`}</Text>
      </View>
    </Screen>
  );
}

function Info({ k, title, icon, children, open, onToggle }: { k: string; title: string; icon: string; children: string; open: string | null; onToggle: (k: string) => void }) {
  return (
    <>
      <ListRow icon={icon as never} title={title} onPress={() => onToggle(k)} right={<Icon name={open === k ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />} />
      {open === k ? <Text variant="caption" style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md, color: colors.text }}>{children}</Text> : null}
    </>
  );
}
