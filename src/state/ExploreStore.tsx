/**
 * Explore screen preferences (search, filters, sorting, location).
 * Kept in context so they survive navigating into a job and back.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { JobMode, PricingType } from '../domain/types';

/** The All jobs / In-person / Remote switch under the Explore heading (remembered on this device). */
export type ModeTab = 'all' | 'in_person' | 'remote';
const MODE_KEY = 'oddjob.explore.mode';

export type SortKey = 'closest' | 'newest' | 'price_high' | 'price_low' | 'shortest';

export interface ExploreFilters {
  categories: string[];
  minPrice: number | null; // cents
  maxPrice: number | null;
  maxDuration: number | null; // minutes
  maxDistanceKm: number | null;
  locality: string | null;
  pricing: PricingType | null;
  mode: JobMode | null;
  asapOnly: boolean;
  date: string | null; // yyyy-mm-dd
}

export const EMPTY_FILTERS: ExploreFilters = {
  categories: [],
  minPrice: null,
  maxPrice: null,
  maxDuration: null,
  maxDistanceKm: null,
  locality: null,
  pricing: null,
  mode: null,
  asapOnly: false,
  date: null,
};

export function activeFilterCount(f: ExploreFilters) {
  return (
    (f.categories.length ? 1 : 0) +
    (f.minPrice != null || f.maxPrice != null ? 1 : 0) +
    (f.maxDuration != null ? 1 : 0) +
    (f.maxDistanceKm != null ? 1 : 0) +
    (f.locality ? 1 : 0) +
    (f.pricing ? 1 : 0) +
    (f.asapOnly ? 1 : 0) +
    (f.date ? 1 : 0)
  );
}

interface Store {
  query: string;
  setQuery: (q: string) => void;
  sort: SortKey;
  setSort: (s: SortKey) => void;
  filters: ExploreFilters;
  setFilters: (f: ExploreFilters) => void;
  origin: { label: string; lat: number; lng: number; source: 'gps' | 'locality' } | null;
  setOrigin: (o: Store['origin']) => void;
  modeTab: ModeTab;
  setModeTab: (m: ModeTab) => void;
}

const Ctx = createContext<Store | null>(null);
export const useExplore = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('ExploreProvider missing');
  return c;
};

export function ExploreProvider({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('closest');
  const [filters, setFilters] = useState<ExploreFilters>(EMPTY_FILTERS);
  const [origin, setOrigin] = useState<Store['origin']>(null);
  const [modeTab, setModeTabState] = useState<ModeTab>('all');
  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY)
      .then((v) => {
        if (v === 'in_person' || v === 'remote' || v === 'all') setModeTabState(v);
      })
      .catch(() => {});
  }, []);
  const setModeTab = useCallback((m: ModeTab) => {
    setModeTabState(m);
    AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
  }, []);
  return <Ctx.Provider value={{ query, setQuery, sort, setSort, filters, setFilters, origin, setOrigin, modeTab, setModeTab }}>{children}</Ctx.Provider>;
}
