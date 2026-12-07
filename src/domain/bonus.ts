/**
 * ASAP completion bonus (simulated).
 *
 * A customer can add an optional bonus to an ASAP job, paid only if the worker
 * asks for completion within a set time of the booking. The standard payment is
 * never reduced. Checkout secures both amounts; the booking fee is calculated on
 * the most the customer could pay, and the bonus's share of the fee is refunded
 * with the bonus if it isn't earned. Same rules as the Postgres functions in
 * migration 20261207000007.
 */
import { euro, duration } from './format';

export const BONUS_MIN_CENTS = 200;
/** A bonus can be at most half the job payment, and at most €100. */
export const BONUS_MAX_SHARE = 0.5;
export const BONUS_MAX_CENTS = 10000;
export const BONUS_WINDOWS = [60, 120, 180, 240, 360, 480];
/**
 * No speed incentives on physically risky work. Moving and lifting is the only
 * beta category where rushing raises the risk of injury.
 */
export const BONUS_EXCLUDED_CATEGORIES = ['moving'];

export type BonusStatus = 'none' | 'pending' | 'earned' | 'missed' | 'disputed' | 'released' | 'refunded';

export interface BonusFields {
  scheduleType: string | null;
  categoryId: string | null;
  endAt?: string | null;
  priceCents: number | null;
  durationMinutes: number | null;
  bonusCents?: number | null;
  bonusWindowMinutes?: number | null;
}

export const bonusAllowedFor = (j: Pick<BonusFields, 'scheduleType' | 'categoryId' | 'endAt'>) =>
  j.scheduleType === 'asap' && !j.endAt && !BONUS_EXCLUDED_CATEGORIES.includes(j.categoryId ?? '');

/** Maximum bonus for a job payment. */
export const maxBonusCents = (priceCents: number) => Math.min(BONUS_MAX_CENTS, Math.floor((priceCents * BONUS_MAX_SHARE) / 50) * 50);

/** Returns a friendly problem with the bonus, or null if it's fine (or there is none). */
export function bonusProblem(j: BonusFields): string | null {
  const has = j.bonusCents != null || j.bonusWindowMinutes != null;
  if (!has) return null;
  if (j.bonusCents == null || j.bonusWindowMinutes == null) return 'Please choose both the bonus amount and the time limit.';
  if (j.scheduleType !== 'asap') return 'A completion bonus can only be added to ASAP jobs.';
  if (j.endAt) return 'A completion bonus can’t be added to multi-day jobs.';
  if (BONUS_EXCLUDED_CATEGORIES.includes(j.categoryId ?? '')) return 'To keep people safe, moving and lifting jobs can’t have a speed bonus.';
  if (!Number.isInteger(j.bonusCents) || j.bonusCents < BONUS_MIN_CENTS) return `The bonus must be at least ${euro(BONUS_MIN_CENTS)}.`;
  if (j.priceCents != null && j.bonusCents > maxBonusCents(j.priceCents)) return `The bonus can be at most half the job payment (${euro(maxBonusCents(j.priceCents))}).`;
  if (!BONUS_WINDOWS.includes(j.bonusWindowMinutes)) return 'Please choose a time limit for the bonus.';
  if (j.durationMinutes != null && j.bonusWindowMinutes < j.durationMinutes) return 'The time limit must be at least as long as the estimated duration.';
  return null;
}

export const bonusWindowText = (minutes: number) => duration(minutes);

/** "€10 bonus if completed within 3 hrs of booking" */
export const bonusConditionText = (bonusCents: number, windowMinutes: number) =>
  `${euro(bonusCents)} bonus if the work is completed within ${bonusWindowText(windowMinutes)} of booking`;

export const BONUS_STATUS_TEXT: Record<BonusStatus, { label: string; tone: 'primary' | 'success' | 'warning' | 'muted' | 'danger' }> = {
  none: { label: 'No bonus', tone: 'muted' },
  pending: { label: 'Bonus available', tone: 'primary' },
  earned: { label: 'Bonus earned', tone: 'success' },
  missed: { label: 'Bonus not earned', tone: 'warning' },
  disputed: { label: 'Bonus disputed', tone: 'danger' },
  released: { label: 'Bonus paid', tone: 'success' },
  refunded: { label: 'Bonus refunded', tone: 'muted' },
};
