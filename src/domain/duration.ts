/**
 * Job length rules shared by the app, the local engine and (mirrored) the
 * Postgres functions. A multi-day job has a start (scheduledAt), a last day
 * (endAt, same time of day), and working minutes per day. Its payment is one
 * total for the whole job.
 */
import { dateLong, duration as durationText } from './format';
import type { JobSummary } from './types';

export const MULTI_DAY_MAX_DAYS = 14;
export const DAILY_MIN_MINUTES = 30;
export const DAILY_MAX_MINUTES = 12 * 60;
export const SINGLE_MAX_MINUTES = 24 * 60;

/** Number of calendar days from the start to the last day, inclusive (time-zone safe). */
export function workingDays(startIso: string, endIso: string): number {
  return Math.round((Date.parse(endIso) - Date.parse(startIso)) / 86400000) + 1;
}

export type DurationKind = 'under30' | 'm30' | 'hours' | 'over8' | 'multi' | 'custom';

export const DURATION_KINDS: { id: DurationKind; label: string }[] = [
  { id: 'under30', label: 'Under 30 min' },
  { id: 'm30', label: '30 min' },
  { id: 'hours', label: '1–8 hours' },
  { id: 'over8', label: '8+ hours' },
  { id: 'multi', label: 'Multiple days' },
  { id: 'custom', label: 'Custom' },
];

/** Best guess of which option produced a saved duration (used when reopening a draft). */
export function durationKindOf(minutes: number | null, endAt: string | null): DurationKind | null {
  if (endAt) return 'multi';
  if (!minutes) return null;
  if (minutes < 30) return 'under30';
  if (minutes === 30) return 'm30';
  if (minutes % 60 === 0 && minutes >= 60 && minutes <= 480) return 'hours';
  if (minutes > 480 && minutes % 60 === 0) return 'over8';
  return 'custom';
}

export function isMultiDay(j: Pick<JobSummary, 'endAt'>): boolean {
  return !!j.endAt;
}

/** "Under 30 min", "2 hrs", or "3 days · 6 hrs a day". */
export function jobDurationText(j: Pick<JobSummary, 'durationMinutes' | 'endAt' | 'dailyMinutes' | 'scheduledAt'>): string {
  if (j.endAt && j.scheduledAt && j.dailyMinutes) {
    const days = workingDays(j.scheduledAt, j.endAt);
    return `${days} days · ${durationText(j.dailyMinutes)} a day`;
  }
  return durationText(j.durationMinutes);
}

/** "Mon 7 Dec 2026 – Wed 9 Dec 2026" for multi-day jobs. */
export function multiDayRange(j: Pick<JobSummary, 'scheduledAt' | 'endAt'>): string | null {
  if (!j.endAt || !j.scheduledAt) return null;
  return `${dateLong(j.scheduledAt)} – ${dateLong(j.endAt)}`;
}

/**
 * Checks the multi-day fields. Returns a friendly message, or null when valid.
 * Mirrors the Postgres `_validate_listing` checks added in migration 005.
 */
export function multiDayProblem(j: { scheduleType: string | null; scheduledAt: string | null; endAt: string | null; dailyMinutes: number | null; durationMinutes: number | null }): string | null {
  if (!j.endAt) return null;
  if (j.scheduleType !== 'scheduled' || !j.scheduledAt) return 'Multi-day jobs need a start date and time.';
  if (isNaN(Date.parse(j.endAt))) return 'Please choose the last day of the job.';
  const days = workingDays(j.scheduledAt, j.endAt);
  if (days < 2) return 'The last day must be after the first day.';
  if (days > MULTI_DAY_MAX_DAYS) return `Multi-day jobs can last up to ${MULTI_DAY_MAX_DAYS} days during the beta.`;
  if (!j.dailyMinutes || !Number.isInteger(j.dailyMinutes) || j.dailyMinutes < DAILY_MIN_MINUTES || j.dailyMinutes > DAILY_MAX_MINUTES)
    return 'Please choose between 30 minutes and 12 hours of work per day.';
  if (j.durationMinutes !== days * j.dailyMinutes) return 'The total duration doesn’t match the days and hours. Please check them.';
  return null;
}

/** Longer form for details screens: "3 days · 6 hrs a day (18 hrs in total)". */
export function jobDurationLong(j: Pick<JobSummary, 'durationMinutes' | 'endAt' | 'dailyMinutes' | 'scheduledAt'>): string {
  const base = jobDurationText(j);
  return j.endAt && j.dailyMinutes ? `${base} (${durationText(j.durationMinutes)} in total)` : base;
}
