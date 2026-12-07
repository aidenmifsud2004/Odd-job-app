import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FilterSheet } from '../../components/explore/FilterSheet';
import { LocationSheet } from '../../components/explore/LocationSheet';
import { JobCard } from '../../components/JobCard';
import { BetaPill, Button, EmptyState, ErrorState, Icon, IconButton, Loading, Text, Wordmark, useFeedback, type IconName } from '../../components/ui';
import { findLocality } from '../../domain/localities';
import { applyExplore } from '../../domain/marketplace';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { buildDemoJobSeeds } from '../../services/demo/simulator';
import { useApp } from '../../state/AppProvider';
import { EMPTY_FILTERS, activeFilterCount, useExplore, type ModeTab } from '../../state/ExploreStore';
import { useLoad } from '../../state/useLoad';
import { appearance, colors, fs, radius, spacing, touch } from '../../theme/tokens';

/** With larger text, stack the switch's icon above its label so nothing gets cut off. */
const STACK_MODES = appearance.scale > 1.05;

const MODES: { value: ModeTab; label: string; icon: IconName }[] = [
  { value: 'all', label: 'All jobs', icon: 'apps-outline' },
  { value: 'in_person', label: 'In-person', icon: 'walk-outline' },
  { value: 'remote', label: 'Remote', icon: 'laptop-outline' },
];

/**
 * The marketplace — Odd Job's landing page. Two things are obvious at a glance:
 * post a job to get help (the big button), or find a job to earn (the list).
 * Sorting, location and advanced filters live in one "Filters" sheet.
 */
export default function Explore() {
  const { categories, unread, profile, settings } = useApp();
  const { query, setQuery, sort, setSort, filters, setFilters, origin, setOrigin, modeTab, setModeTab } = useExplore();
  const fb = useFeedback();
  const [showFilters, setShowFilters] = useState(false);
  const [showLocation, setShowLocation] = useState(false);
  const [addingDemo, setAddingDemo] = useState(false);
  const { data, loading, error, refreshing, refresh, reload } = useLoad(() => backend.listMarketplace(), [], { interval: 8000 });

  // Default the distance origin to the user's profile locality (if set).
  useEffect(() => {
    if (!origin && profile?.locality) {
      const l = findLocality(profile.locality);
      if (l) setOrigin({ label: l.name, lat: l.lat, lng: l.lng, source: 'locality' });
    }
  }, [origin, profile?.locality, setOrigin]);

  const effectiveFilters = useMemo(() => ({ ...filters, mode: modeTab === 'all' ? null : modeTab }), [filters, modeTab]);
  const jobs = useMemo(() => applyExplore(data ?? [], { query, filters: effectiveFilters, sort, origin, categories }), [data, query, effectiveFilters, sort, origin, categories]);
  const nFilters = activeFilterCount(filters);
  const firstRemoteIndex = sort === 'closest' && modeTab === 'all' ? jobs.findIndex((j) => j.mode === 'remote') : -1;

  /** Adds three new demo jobs (new titles, pay and photos). Existing applications and bookings are left alone. */
  const addDemoJobs = async () => {
    if (addingDemo) return;
    setAddingDemo(true);
    try {
      const shownTitles = (data ?? []).filter((j) => j.isDemo).map((j) => j.title);
      await backend.demoSeedJobs(buildDemoJobSeeds(new Date(), Math.random, shownTitles));
      await reload();
      fb.toast('Three new demo jobs added', { icon: 'sparkles-outline' });
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setAddingDemo(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Wordmark size={26} />
          <BetaPill onPress={() => router.push('/beta')} />
        </View>
        <IconButton icon="notifications-outline" label="Notifications" badge={unread.notifications} onPress={() => router.push('/notifications')} />
      </View>

      {/* Purpose 1: get help. */}
      <Pressable onPress={() => router.push('/post-job')} accessibilityRole="button" accessibilityLabel="Post a job. Get help with a task." testID="explore-post-job" style={({ pressed }) => [styles.postCard, pressed && { backgroundColor: colors.primaryPressed }]}>
        <View style={styles.postIcon}>
          <Icon name="add" size={28} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="subheading" color={colors.onPrimary}>Post a job</Text>
          <Text variant="caption" color={colors.onPrimary}>Need a hand? Get help with a task.</Text>
        </View>
        <Icon name="chevron-forward" size={22} color={colors.onPrimary} />
      </Pressable>

      {/* Purpose 2: earn. */}
      <View style={styles.headingRow}>
        <View style={{ flexGrow: 1, flexBasis: 180 }}>
          <Text variant="title" accessibilityRole="header">Available jobs</Text>
          <Text variant="caption">Apply to earn a little extra.</Text>
        </View>
        {settings.betaToolsEnabled ? (
          <Pressable
            onPress={addDemoJobs}
            disabled={addingDemo}
            accessibilityRole="button"
            accessibilityLabel="Add three demo jobs"
            accessibilityHint="Adds three fictional practice jobs to this list"
            accessibilityState={{ disabled: addingDemo, busy: addingDemo }}
            style={({ pressed }) => [styles.demoBtn, pressed && { backgroundColor: colors.primarySoftPressed }]}
            testID="explore-refresh-demo"
          >
            {addingDemo ? <ActivityIndicator size="small" color={colors.primaryDark} /> : <Icon name="sparkles-outline" size={16} color={colors.primaryDark} />}
            <Text style={styles.demoText}>Demo jobs</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.modes} accessibilityRole="tablist">
        {MODES.map((m) => {
          const active = modeTab === m.value;
          return (
            <Pressable key={m.value} onPress={() => setModeTab(m.value)} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={m.label} testID={`mode-${m.value}`} style={[styles.mode, active && styles.modeActive]}>
              <Icon name={m.icon} size={18} color={active ? colors.onPrimary : colors.primaryDark} />
              <Text style={[styles.modeText, active && { color: colors.onPrimary }]}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.searchRow}>
        <View style={styles.search}>
          <Icon name="search-outline" size={20} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search jobs"
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            returnKeyType="search"
            accessibilityLabel="Search jobs"
            testID="explore-search"
          />
          {query ? <IconButton icon="close-circle" label="Clear search" size={20} color={colors.textMuted} onPress={() => setQuery('')} style={{ width: 36, height: 36 }} /> : null}
        </View>
        <Pressable onPress={() => setShowFilters(true)} accessibilityRole="button" accessibilityLabel={nFilters ? `Filters and sort, ${nFilters} active` : 'Filters and sort'} testID="explore-filters" style={({ pressed }) => [styles.filterBtn, nFilters > 0 && styles.filterBtnActive, pressed && { backgroundColor: colors.surfacePressed }]}>
          <Icon name="options-outline" size={20} color={nFilters ? colors.onPrimary : colors.primaryDark} />
          <Text style={[styles.filterText, nFilters > 0 && { color: colors.onPrimary }]}>{nFilters ? `Filters · ${nFilters}` : 'Filters'}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      {loading && !data ? (
        <>
          {header}
          <Loading />
        </>
      ) : error && !data ? (
        <>
          {header}
          <ErrorState message={error} onRetry={reload} />
        </>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(j) => j.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: spacing.xxxl * 2 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
          ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
          renderItem={({ item, index }) => (
            <View style={{ paddingHorizontal: spacing.lg }}>
              {index === firstRemoteIndex ? (
                <Text variant="label" style={{ marginTop: index ? spacing.md : 0, marginBottom: spacing.sm }}>
                  Remote jobs · do them from anywhere
                </Text>
              ) : null}
              <JobCard job={item} categories={categories} distanceKm={item.distanceKm} onPress={() => router.push(`/job/${item.id}`)} />
            </View>
          )}
          ListEmptyComponent={
            (data?.length ?? 0) === 0 ? (
              <EmptyState icon="briefcase-outline" title="No jobs yet" body="New jobs appear here as soon as they’re posted. Pull down to refresh." />
            ) : (
              <EmptyState
                icon="search-outline"
                title={modeTab === 'remote' ? 'No remote jobs match' : modeTab === 'in_person' ? 'No in-person jobs match' : 'No jobs match'}
                body="Try another search, switch to All jobs, or clear your filters."
                action={<Button title="Show all jobs" variant="secondary" size="sm" onPress={() => { setFilters(EMPTY_FILTERS); setQuery(''); setModeTab('all'); }} testID="explore-clear" />}
              />
            )
          }
        />
      )}

      <FilterSheet
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        value={filters}
        sort={sort}
        onApply={(f, s) => { setFilters(f); setSort(s); }}
        categories={categories}
        hasOrigin={!!origin}
        originLabel={origin?.label ?? null}
        onOpenLocation={() => { setShowFilters(false); setShowLocation(true); }}
      />
      <LocationSheet visible={showLocation} onClose={() => setShowLocation(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.xs },
  postCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, minHeight: 72 },
  postIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.onPrimary, alignItems: 'center', justifyContent: 'center' },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.xs },
  demoBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touch.min, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  demoText: { fontSize: fs(14), fontWeight: '600', color: colors.primaryDark },
  modes: { flexDirection: 'row', gap: spacing.xs, backgroundColor: colors.surface, borderRadius: STACK_MODES ? radius.xl : radius.pill, borderWidth: 1, borderColor: colors.border, padding: 4 },
  mode: { flex: 1, flexDirection: STACK_MODES ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: STACK_MODES ? 0 : 5, minHeight: STACK_MODES ? 56 : 40, borderRadius: STACK_MODES ? radius.lg : radius.pill, paddingHorizontal: 4, paddingVertical: STACK_MODES ? 4 : 0 },
  modeActive: { backgroundColor: colors.primary },
  modeText: { fontSize: fs(14), fontWeight: '600', color: colors.primaryDark, flexShrink: 1, textAlign: 'center' },
  searchRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.field, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, paddingLeft: spacing.lg, paddingRight: spacing.xs, minHeight: 48 },
  searchInput: { flex: 1, minWidth: 0, fontSize: fs(16), color: colors.text, paddingVertical: 10, outlineStyle: 'none' } as object,
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface },
  filterBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { fontSize: fs(15), fontWeight: '600', color: colors.primaryDark },
});
