/**
 * Sorting and filtering applicants. The default keeps the neutral order people
 * applied in. Unrated newcomers are never treated as 0 stars: rating filters
 * leave them out only when you pick a minimum rating, and "New" shows them alone.
 */
import type { ApplicantListItem } from './types';

export type ApplicantSort = 'default' | 'rating' | 'completed' | 'newest' | 'lowest' | 'highest';
export type ApplicantFilter = 'all' | '3' | '4' | '4.5' | '5' | 'new';

export const APPLICANT_SORTS: { id: ApplicantSort; label: string }[] = [
  { id: 'default', label: 'Order applied' },
  { id: 'rating', label: 'Highest rating' },
  { id: 'completed', label: 'Most jobs done' },
  { id: 'newest', label: 'Newest' },
  { id: 'lowest', label: 'Lowest offer' },
  { id: 'highest', label: 'Highest offer' },
];

export const APPLICANT_FILTERS: { id: ApplicantFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: '3', label: '3+ stars' },
  { id: '4', label: '4+ stars' },
  { id: '4.5', label: '4.5+ stars' },
  { id: '5', label: '5 stars' },
  { id: 'new', label: 'New / unrated' },
];

export function filterApplicants(list: ApplicantListItem[], f: ApplicantFilter): ApplicantListItem[] {
  if (f === 'all') return list;
  if (f === 'new') return list.filter((a) => a.worker.workerRating.average == null);
  const min = parseFloat(f);
  return list.filter((a) => a.worker.workerRating.average != null && a.worker.workerRating.average >= min);
}

export function sortApplicants(list: ApplicantListItem[], s: ApplicantSort): ApplicantListItem[] {
  const applied = (a: ApplicantListItem, b: ApplicantListItem) => a.createdAt.localeCompare(b.createdAt);
  const out = [...list];
  switch (s) {
    case 'default':
      return out.sort(applied);
    case 'rating':
      // Rated people first by average (then number of reviews); unrated keep their applied order after them.
      return out.sort((a, b) => {
        const ra = a.worker.workerRating.average;
        const rb = b.worker.workerRating.average;
        if (ra == null && rb == null) return applied(a, b);
        if (ra == null) return 1;
        if (rb == null) return -1;
        return rb - ra || b.worker.workerRating.count - a.worker.workerRating.count || applied(a, b);
      });
    case 'completed':
      return out.sort((a, b) => b.worker.completedJobs - a.worker.completedJobs || applied(a, b));
    case 'newest':
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'lowest':
      return out.sort((a, b) => a.amountCents - b.amountCents || applied(a, b));
    case 'highest':
      return out.sort((a, b) => b.amountCents - a.amountCents || applied(a, b));
  }
}
