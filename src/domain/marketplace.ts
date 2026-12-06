/**
 * Pure search / filter / sort logic for the Explore screen.
 *
 * Proximity sorting ("Closest first", the default):
 *   1. In-person jobs, nearest locality first (ties: newest first).
 *   2. Remote jobs after all in-person jobs, newest first — they are never hidden
 *      by distance filters because distance does not apply to them.
 */
import type { ExploreFilters, SortKey } from '../state/ExploreStore';
import { categoryName } from './categories';
import { distanceKm, findLocality } from './localities';
import type { Category, JobSummary } from './types';

export interface RankedJob extends JobSummary {
  distanceKm: number | null;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function applyExplore(jobs: JobSummary[], opts: { query: string; filters: ExploreFilters; sort: SortKey; origin: { lat: number; lng: number } | null; categories: Category[] }): RankedJob[] {
  const { query, filters: f, sort, origin, categories } = opts;
  const q = fold(query.trim());
  const terms = q.split(/\s+/).filter(Boolean);

  let list: RankedJob[] = jobs.map((j) => {
    const loc = j.mode === 'in_person' ? findLocality(j.locality) : undefined;
    return { ...j, distanceKm: origin && loc ? distanceKm(origin, loc) : null };
  });

  if (terms.length) {
    list = list.filter((j) => {
      const hay = fold(`${j.title} ${j.description} ${categoryName(categories, j.categoryId)} ${j.locality ?? ''}`);
      return terms.every((t) => hay.includes(t));
    });
  }
  if (f.categories.length) list = list.filter((j) => f.categories.includes(j.categoryId));
  if (f.minPrice != null) list = list.filter((j) => j.priceCents >= f.minPrice!);
  if (f.maxPrice != null) list = list.filter((j) => j.priceCents <= f.maxPrice!);
  if (f.maxDuration != null) list = list.filter((j) => j.durationMinutes <= f.maxDuration!);
  if (f.mode) list = list.filter((j) => j.mode === f.mode);
  if (f.pricing) list = list.filter((j) => j.pricing === f.pricing);
  if (f.asapOnly) list = list.filter((j) => j.scheduleType === 'asap');
  if (f.locality) list = list.filter((j) => j.mode === 'remote' || j.locality === f.locality);
  if (f.maxDistanceKm != null && origin) list = list.filter((j) => j.mode === 'remote' || (j.distanceKm != null && j.distanceKm <= f.maxDistanceKm!));
  if (f.date) {
    list = list.filter((j) => {
      if (j.scheduleType === 'scheduled' && j.scheduledAt) return localDay(j.scheduledAt) === f.date;
      if (j.deadline) return localDay(j.deadline) >= f.date!;
      return true; // ASAP / flexible jobs fit any date
    });
  }

  const newest = (a: RankedJob, b: RankedJob) => Date.parse(b.publishedAt ?? b.createdAt) - Date.parse(a.publishedAt ?? a.createdAt);
  const cmp: Record<SortKey, (a: RankedJob, b: RankedJob) => number> = {
    closest: (a, b) => {
      const ar = a.mode === 'remote' ? 1 : 0;
      const br = b.mode === 'remote' ? 1 : 0;
      if (ar !== br) return ar - br;
      if (ar === 1) return newest(a, b);
      const ad = a.distanceKm ?? Number.MAX_SAFE_INTEGER;
      const bd = b.distanceKm ?? Number.MAX_SAFE_INTEGER;
      return ad - bd || newest(a, b);
    },
    newest,
    price_high: (a, b) => b.priceCents - a.priceCents || newest(a, b),
    price_low: (a, b) => a.priceCents - b.priceCents || newest(a, b),
    shortest: (a, b) => a.durationMinutes - b.durationMinutes || newest(a, b),
  };
  return list.sort(cmp[sort]);
}

export function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const SORT_LABELS: Record<SortKey, string> = {
  closest: 'Closest first',
  newest: 'Newest first',
  price_high: 'Highest payment',
  price_low: 'Lowest payment',
  shortest: 'Shortest duration',
};
