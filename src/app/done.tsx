import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { Button, Header, Icon, Screen, Text } from '../components/ui';
import { colors, spacing } from '../theme/tokens';

/**
 * Confirmation shown after posting a job, booking someone or leaving a review.
 *
 * The form that led here is *replaced* by this screen, so going back never
 * returns to a finished form (and can't submit it twice). Both main buttons
 * return to the tabs instead of stacking new copies of them.
 */
type Kind = 'posted' | 'booked' | 'reviewed';

type Params = { kind?: Kind; id?: string; title?: string; name?: string; tab?: 'hiring' | 'working' };

function content(p: Params) {
  switch (p.kind) {
    case 'posted':
      return {
        title: 'Your job is live',
        body: 'People can now apply. You’ll get a notification for each application — take your time choosing.',
        more: p.id ? { label: 'View applications', href: `/manage/${p.id}`, testID: 'view-listing' } : null,
        tab: 'hiring' as const,
      };
    case 'booked':
      return {
        title: 'Booking confirmed',
        body: `${p.name ?? 'Your helper'} is booked${p.title ? ` for “${p.title}”` : ''}. The simulated payment is held and released when you confirm the job is complete.`,
        more: p.id ? { label: 'View booking', href: `/booking/${p.id}`, testID: 'view-booking' } : null,
        tab: 'hiring' as const,
      };
    case 'reviewed':
      return {
        title: 'Thanks for your review',
        body: 'Reviews are double-blind: yours is published once you’ve both reviewed, or when the 7-day review window closes.',
        more: null,
        tab: p.tab === 'working' ? ('working' as const) : ('hiring' as const),
      };
    default:
      return { title: 'All done', body: 'Everything is saved.', more: null, tab: 'hiring' as const };
  }
}

const toExplore = () => router.dismissTo('/');

export default function Done() {
  const params = useLocalSearchParams<Params>();
  const c = content(params);

  // Android back button: go to Explore rather than back into a finished form.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      toExplore();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <Screen header={<Header back={false} />} scroll={false}>
      <View style={styles.done} testID={`done-${params.kind ?? 'other'}`}>
        <View style={styles.doneIcon}>
          <Icon name="checkmark" size={40} color={colors.onSuccess} />
        </View>
        <Text variant="title" align="center" accessibilityRole="header">
          {c.title}
        </Text>
        <Text variant="body" align="center" color={colors.textSecondary} style={{ maxWidth: 330 }}>
          {c.body}
        </Text>
        <View style={styles.actions}>
          <Button title="Back to Explore" icon="search-outline" size="lg" full onPress={toExplore} testID="done-explore" />
          <Button title="View My Jobs" icon="briefcase-outline" variant="secondary" size="lg" full onPress={() => router.dismissTo(`/my-jobs?tab=${c.tab}`)} testID="done-my-jobs" />
          {c.more ? <Button title={c.more.label} variant="ghost" full onPress={() => router.replace(c.more!.href as never)} testID={c.more.testID} /> : null}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  doneIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  actions: { gap: spacing.sm, alignSelf: 'stretch', marginTop: spacing.xl },
});
