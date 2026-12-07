/**
 * Quick review reasons. Which list is shown depends on the star rating and on
 * who is being reviewed. 4–5 stars: positive tags; 1–2 stars: improvement
 * tags; 3 stars: both. Safety allegations are deliberately NOT tags — serious
 * incidents go to Safety → Report a safety concern.
 *
 * Mirrored in supabase/migrations/20261207000006_*.sql (`_review_tag_ok`).
 * Keep ids stable: they are stored with each review.
 */
export type ReviewRole = 'customer_to_worker' | 'worker_to_customer';
export interface ReviewTag {
  id: string;
  label: string;
  positive: boolean;
}

/** Tags for reviewing a worker. */
export const WORKER_TAGS: ReviewTag[] = [
  { id: 'on_time', label: 'Arrived on time', positive: true },
  { id: 'great_communication', label: 'Great communication', positive: true },
  { id: 'excellent_quality', label: 'Excellent quality of work', positive: true },
  { id: 'friendly', label: 'Friendly and respectful', positive: true },
  { id: 'efficient', label: 'Efficient', positive: true },
  { id: 'well_prepared', label: 'Well prepared', positive: true },
  { id: 'would_hire_again', label: 'Would hire again', positive: true },
  { id: 'late', label: 'Arrived late', positive: false },
  { id: 'poor_communication', label: 'Poor communication', positive: false },
  { id: 'not_as_agreed', label: 'Work not completed as agreed', positive: false },
  { id: 'poor_quality', label: 'Poor quality of work', positive: false },
  { id: 'unprofessional', label: 'Unprofessional behaviour', positive: false },
  { id: 'unprepared', label: 'Inadequately prepared', positive: false },
];

/** Tags for reviewing a customer. */
export const CUSTOMER_TAGS: ReviewTag[] = [
  { id: 'clear_instructions', label: 'Clear instructions', positive: true },
  { id: 'friendly', label: 'Friendly and respectful', positive: true },
  { id: 'accurate_description', label: 'Accurate job description', positive: true },
  { id: 'good_communication', label: 'Good communication', positive: true },
  { id: 'well_organised', label: 'Well organised', positive: true },
  { id: 'would_work_again', label: 'Would work with again', positive: true },
  { id: 'unclear_instructions', label: 'Unclear instructions', positive: false },
  { id: 'misleading_description', label: 'Misleading job description', positive: false },
  { id: 'poor_communication', label: 'Poor communication', positive: false },
  { id: 'unreasonable_requests', label: 'Unreasonable additional requests', positive: false },
  { id: 'disrespectful', label: 'Disrespectful behaviour', positive: false },
  { id: 'unprepared_booking', label: 'Unprepared for the booking', positive: false },
];

export const MAX_REVIEW_TAGS = 6;
/** Profile highlights need at least this many published reviews, and a tag mentioned at least twice. */
export const HIGHLIGHT_MIN_REVIEWS = 3;
export const HIGHLIGHT_MIN_MENTIONS = 2;

export function tagsFor(role: ReviewRole): ReviewTag[] {
  return role === 'customer_to_worker' ? WORKER_TAGS : CUSTOMER_TAGS;
}

/** The tags offered for a star rating. */
export function tagsForRating(role: ReviewRole, rating: number): ReviewTag[] {
  if (rating < 1) return [];
  return tagsFor(role).filter((t) => (rating >= 4 ? t.positive : rating <= 2 ? !t.positive : true));
}

export function tagAllowed(role: ReviewRole, rating: number, id: string): boolean {
  return tagsForRating(role, rating).some((t) => t.id === id);
}

export function tagLabel(role: ReviewRole, id: string): string {
  return tagsFor(role).find((t) => t.id === id)?.label ?? id;
}

export const REVIEW_DISPUTE_REASONS: { id: string; label: string }[] = [
  { id: 'false', label: 'False or misleading information' },
  { id: 'offensive', label: 'Offensive or inappropriate language' },
  { id: 'harassment', label: 'Harassment or discrimination' },
  { id: 'unrelated', label: 'Review unrelated to the completed job' },
  { id: 'private', label: 'Disclosure of private information' },
  { id: 'fraud', label: 'Manipulated or fraudulent review' },
  { id: 'other', label: 'Other' },
];

export const REVIEW_DISPUTE_STATUS: Record<string, { label: string; tone: 'primary' | 'warning' | 'success' | 'muted' }> = {
  submitted: { label: 'Submitted', tone: 'primary' },
  under_review: { label: 'Under review', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'muted' },
};

export const SAFETY_CATEGORIES: { id: string; label: string }[] = [
  { id: 'felt_unsafe', label: 'I felt unsafe' },
  { id: 'threatening', label: 'Threatening or aggressive behaviour' },
  { id: 'harassment', label: 'Harassment or unwanted contact' },
  { id: 'unsafe_conditions', label: 'Unsafe working conditions' },
  { id: 'different_person', label: 'The person was not who they said' },
  { id: 'other', label: 'Something else' },
];
