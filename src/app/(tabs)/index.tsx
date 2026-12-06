import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FilterSheet } from '../../components/explore/FilterSheet';
import { LocationSheet } from '../../components/explore/LocationSheet';
import { JobCard } from '../../components/JobCard';
import { BetaPill, Button, Chip, EmptyState, ErrorState, Icon, IconButton, Loading, Sheet, Text, Wordmark, useFeedback } from '../../components/ui';
import { findLocality } from '../../domain/localities';
import { SORT_LABELS, applyExplore } from '../../domain/marketplace';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { buildDemoJobSeeds } from '../../services/demo/simulator';
import { useApp } from '../../state/AppProvider';
import { EMPTY_FILTERS, activeFilterCount, useExplore, type SortKey } from '../../state/ExploreStore';
import { useLoad } from '../../state/useLoad';
import { colors, radius, spacing } from '../../theme/tokens';

export default function Explore() {
  const { categories, unread, profile, settings } = useApp();
  const fb = useFeedback();
  const [refreshingDemo, setRefreshingDemo] = useState(false);
  const { query, setQuery, sort, setSort, filters, setFilters, origin, setOrigin } = useExplore();
  const [showFilters, setShowFilters] = useState(false);
  const [showSort, setShowSort] = useState(false);
  const [showLocation, setShowLocation] = useState(false);
  const { data, loading, error, refreshing, refresh, reload } = useLoad(() => backend.listMarketplace(), [], { interval: 8000 });

  // Default the distance origin to the user's profile locality (if set).
  useEffect(() => {
    if (!origin && profile?.locality) {
      const l = findLocality(profile.locality);
      if (l) setOrigin({ label: l.name, lat: l.lat, lng: l.lng, source: 'locality' });
    }
  }, [origin, profile?.locality, setOrigin]);

  const jobs = useMemo(() => applyExplore(data ?? [], { query, filters, sort, origin, categories }), [data, query, filters, sort, origin, categories]);
  const nFilters = activeFilterCount(filters);

  /** Adds three new demo jobs (new titles, pay and photos). Existing applications and bookings are left alone. */
  const refreshDemoJobs = async () => {
    if (refreshingDemo) return;
    setRefreshingDemo(true);
    try {
      const shownTitles = (data ?? []).filter((j) => j.isDemo).map((j) => j.title);
      await backend.demoSeedJobs(buildDemoJobSeeds(new Date(), Math.random, shownTitles));
      await reload();
      fb.toast('Three new demo jobs added', { icon: 'sparkles-outline' });
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setRefreshingDemo(false);
    }
  };
  const firstRemoteIndex = sort === 'closest' ? jobs.findIndex((j) => j.mode === 'remote') : -1;

  const header = (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Wordmark size={26} />
          <BetaPill onPress={() => router.push('/beta')} />
        </View>
        <IconButton icon="notifications-outline" label="Notifications" badge={unread.notifications} onPress={() => router.push('/notifications')} />
      </View>
      <View style={styles.headingRow}>
        <Text variant="title" accessibilityRole="header">Explore</Text>
        {settings.betaToolsEnabled ? (
          <Pressable
            onPress={refreshDemoJobs}
            disabled={refreshingDemo}
            accessibilityRole="button"
            accessibilityLabel="Show three new demo jobs"
            accessibilityState={{ disabled: refreshingDemo, busy: refreshingDemo }}
            hitSlop={8}
            style={({ pressed }) => [styles.refresh, pressed && { backgroundColor: colors.backgroundDeep }]}
            testID="explore-refresh-demo"
          >
            {refreshingDemo ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="refresh-outline" size={18} color={colors.primaryDark} />}
          </Pressable>
        ) : null}
      </View>
      <View style={styles.search}>
        <Icon name="search-outline" size={19} color={colors.textSecondary} />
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
        {query ? <IconButton icon="close-circle" label="Clear search" size={18} color={colors.textMuted} onPress={() => setQuery('')} style={{ width: 32, height: 32 }} /> : null}
      </View>
      <View style={styles.controls}>
        <Chip label={origin ? origin.label : 'Set location'} icon="location-outline" onPress={() => setShowLocation(true)} testID="explore-location" />
        <Chip label={SORT_LABELS[sort]} icon="swap-vertical-outline" onPress={() => setShowSort(true)} testID="explore-sort" />
        <Chip label={nFilters ? `Filters · ${nFilters}` : 'Filters'} icon="options-outline" selected={nFilters > 0} onPress={() => setShowFilters(true)} testID="explore-filters" />
      </View>
      {sort === 'closest' && !origin ? (
        <Pressable onPress={() => setShowLocation(true)}>
          <Text variant="caption" color={colors.primaryDark}>Set your location to see the closest jobs first.</Text>
        </Pressable>
      ) : null}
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
                  Remote jobs · do from anywhere
                </Text>
              ) : null}
              <JobCard job={item} categories={categories} onPress={() => router.push(`/job/${item.id}`)} />
            </View>
          )}
          ListEmptyComponent={
            (data?.length ?? 0) === 0 ? (
              <EmptyState icon="briefcase-outline" title="No jobs yet" body="New jobs will appear here as soon as they are posted. Pull down to refresh." />
            ) : (
              <EmptyState
                icon="search-outline"
                title="No jobs match"
                body="Try a different search, or clear your filters to see everything."
                action={<Button title="Clear search and filters" variant="secondary" size="sm" onPress={() => { setFilters(EMPTY_FILTERS); setQuery(''); }} />}
              />
            )
          }
        />
      )}

      <FilterSheet visible={showFilters} onClose={() => setShowFilters(false)} value={filters} onApply={setFilters} categories={categories} hasOrigin={!!origin} />
      <LocationSheet visible={showLocation} onClose={() => setShowLocation(false)} />
      <Sheet visible={showSort} onClose={() => setShowSort(false)} title="Sort jobs">
        {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
          <Pressable key={k} onPress={() => { setSort(k); setShowSort(false); }} style={styles.sortRow} accessibilityRole="button" accessibilityState={{ selected: sort === k }} testID={`sort-${k}`}>
            <Text variant={sort === k ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>{SORT_LABELS[k]}</Text>
            {sort === k ? <Icon name="checkmark" size={20} color={colors.primary} /> : null}
          </Pressable>
        ))}
        <Text variant="caption" style={{ marginTop: spacing.md }}>“Closest first” lists in-person jobs by distance, then remote jobs (newest first).</Text>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.xs },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: -spacing.xs },
  refresh: { width: 34, height: 34, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, paddingLeft: spacing.lg, paddingRight: spacing.xs, minHeight: 46 },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 10, outlineStyle: 'none' } as object,
  controls: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  sortRow: { flexDirection: 'row', alignItems: 'center', minHeight: 50, borderBottomWidth: 1, borderBottomColor: colors.border },
});
