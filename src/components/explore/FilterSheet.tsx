import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { parseEuroInput } from '../../domain/pricing';
import type { Category } from '../../domain/types';
import { EMPTY_FILTERS, type ExploreFilters, type SortKey } from '../../state/ExploreStore';
import { spacing } from '../../theme/tokens';
import { Button, Chip, DateTimeSelector, Input, LocalityField, Sheet, Text } from '../ui';
import { SORT_LABELS, localDay } from '../../domain/marketplace';

const DURATIONS = [
  { label: 'Up to 1 hr', value: 60 },
  { label: 'Up to 2 hrs', value: 120 },
  { label: 'Up to 4 hrs', value: 240 },
  { label: 'Up to a day', value: 480 },
];
const DISTANCES = [2, 5, 10, 20];

function H({ children }: { children: string }) {
  return (
    <Text variant="label" style={{ marginTop: spacing.lg, marginBottom: spacing.sm }}>
      {children}
    </Text>
  );
}

/**
 * "Filters & sort" bottom sheet: everything beyond search and the All / In-person / Remote
 * switch lives here, so the Explore screen itself stays simple.
 */
export function FilterSheet({
  visible,
  onClose,
  value,
  onApply,
  categories,
  hasOrigin,
  sort,
  originLabel,
  onOpenLocation,
}: {
  visible: boolean;
  onClose: () => void;
  value: ExploreFilters;
  onApply: (f: ExploreFilters, sort: SortKey) => void;
  categories: Category[];
  hasOrigin: boolean;
  sort: SortKey;
  originLabel: string | null;
  onOpenLocation: () => void;
}) {
  const [f, setF] = useState(value);
  const [s, setS] = useState<SortKey>(sort);
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  useEffect(() => {
    if (visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the draft filters each time the sheet opens
      setF(value);
      setS(sort);
      setMinText(value.minPrice != null ? String(value.minPrice / 100) : '');
      setMaxText(value.maxPrice != null ? String(value.maxPrice / 100) : '');
    }
  }, [visible, value, sort]);
  const set = (p: Partial<ExploreFilters>) => setF((x) => ({ ...x, ...p }));
  const toggleCat = (id: string) => set({ categories: f.categories.includes(id) ? f.categories.filter((c) => c !== id) : [...f.categories, id] });

  const apply = () => {
    onApply({ ...f, minPrice: minText.trim() ? parseEuroInput(minText) : null, maxPrice: maxText.trim() ? parseEuroInput(maxText) : null }, s);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filters & sort"
      footer={
        <>
          <Button title="Clear all" variant="ghost" onPress={() => { setF(EMPTY_FILTERS); setS('closest'); setMinText(''); setMaxText(''); }} style={{ flex: 1 }} testID="filters-clear" />
          <Button title="Show jobs" onPress={apply} style={{ flex: 1 }} testID="filters-apply" />
        </>
      }
    >
      <H>Sort by</H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
          <Chip key={k} label={SORT_LABELS[k]} selected={s === k} onPress={() => setS(k)} testID={`sort-${k}`} />
        ))}
      </View>

      <H>Your location</H>
      <Button title={originLabel ?? 'Set your location'} icon="location-outline" variant="outline" size="sm" onPress={onOpenLocation} testID="explore-location" />
      <Text variant="caption" style={{ marginTop: spacing.xs }}>Used to show the closest jobs first. Never tracked or stored.</Text>

      <H>Category</H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categories.map((c) => (
          <Chip key={c.id} label={c.name} selected={f.categories.includes(c.id)} onPress={() => toggleCat(c.id)} />
        ))}
      </View>

      <H>Payment</H>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Input prefix="€" placeholder="Min" keyboardType="decimal-pad" value={minText} onChangeText={setMinText} />
        </View>
        <View style={{ flex: 1 }}>
          <Input prefix="€" placeholder="Max" keyboardType="decimal-pad" value={maxText} onChangeText={setMaxText} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
        <Chip label="Fixed or negotiable" selected={!f.pricing} onPress={() => set({ pricing: null })} />
        <Chip label="Fixed price" selected={f.pricing === 'fixed'} onPress={() => set({ pricing: 'fixed' })} />
        <Chip label="Negotiable" selected={f.pricing === 'negotiable'} onPress={() => set({ pricing: 'negotiable' })} />
      </View>

      <H>Estimated duration</H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip label="Any" selected={f.maxDuration == null} onPress={() => set({ maxDuration: null })} />
        {DURATIONS.map((d) => (
          <Chip key={d.value} label={d.label} selected={f.maxDuration === d.value} onPress={() => set({ maxDuration: d.value })} />
        ))}
      </View>

      <H>Distance</H>
      {hasOrigin ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Any" selected={f.maxDistanceKm == null} onPress={() => set({ maxDistanceKm: null })} />
          {DISTANCES.map((d) => (
            <Chip key={d} label={`Within ${d} km`} selected={f.maxDistanceKm === d} onPress={() => set({ maxDistanceKm: d })} />
          ))}
        </View>
      ) : (
        <Text variant="caption">Set your location above to filter by distance.</Text>
      )}
      <Text variant="caption" style={{ marginTop: spacing.xs }}>Remote jobs are always included.</Text>

      <H>Locality</H>
      <LocalityField label="" value={f.locality} onChange={(v) => set({ locality: v })} placeholder="Any locality" allowClear />

      <H>Timing</H>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip label="ASAP only" icon="flash-outline" selected={f.asapOnly} onPress={() => set({ asapOnly: !f.asapOnly })} />
        {f.date ? <Chip label="Clear date" icon="close" onPress={() => set({ date: null })} /> : null}
      </View>
      <Text variant="caption" style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
        Available on a date (scheduled jobs on that day, plus flexible and ASAP jobs)
      </Text>
      <DateTimeSelector value={f.date ? new Date(`${f.date}T12:00:00`).toISOString() : null} onChange={(iso) => set({ date: localDay(iso) })} timeRequired={false} days={30} />
    </Sheet>
  );
}
