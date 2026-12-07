/**
 * Calendar builder: turns "My jobs" (hiring + working) into calendar entries.
 * Pure functions so they can be tested without a screen. No external calendar
 * sync — everything stays inside Odd Job.
 */
import { workingDays } from './duration';
import type { HiringItem, JobSummary, WorkingItem } from './types';

export type CalendarRole = 'hiring' | 'working';

export interface CalendarEntry {
  key: string;
  role: CalendarRole;
  jobId: string;
  bookingId: string | null;
  title: string;
  /** Where tapping the entry goes. */
  link: string;
  /** timed: has a confirmed start; deadline: remote/flexible job due by a date; unscheduled: ASAP or flexible with no time. */
  kind: 'timed' | 'deadline' | 'unscheduled';
  /** Working intervals (one per day for multi-day jobs). Empty unless timed. */
  slots: { start: number; end: number }[];
  /** Deadline time (kind = deadline). */
  due: number | null;
  multiDay: boolean;
  days: number;
  statusLabel: string;
  otherName: string | null;
  isDemo: boolean;
  remote: boolean;
  /** Finished (completed) — shown for history, ignored for conflicts. */
  done: boolean;
  scheduleType: JobSummary['scheduleType'];
}

/** Working intervals for a job with a confirmed start. */
export function jobSlots(j: Pick<JobSummary, 'scheduleType' | 'scheduledAt' | 'endAt' | 'dailyMinutes' | 'durationMinutes'>): { start: number; end: number }[] {
  if (j.scheduleType !== 'scheduled' || !j.scheduledAt) return [];
  const start = Date.parse(j.scheduledAt);
  if (j.endAt && j.dailyMinutes) {
    const days = Math.max(1, workingDays(j.scheduledAt, j.endAt));
    const out: { start: number; end: number }[] = [];
    for (let i = 0; i < days; i++) {
      // Same wall-clock time each day (safe across daylight-saving changes).
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      out.push({ start: d.getTime(), end: d.getTime() + j.dailyMinutes * 60000 });
    }
    return out;
  }
  return [{ start, end: start + Math.max(15, j.durationMinutes) * 60000 }];
}

function entryFor(job: JobSummary, role: CalendarRole, bookingId: string | null, link: string, statusLabel: string, otherName: string | null, done: boolean): CalendarEntry {
  const slots = jobSlots(job);
  const kind: CalendarEntry['kind'] = slots.length ? 'timed' : job.deadline ? 'deadline' : 'unscheduled';
  return {
    key: `${role}-${job.id}`,
    role,
    jobId: job.id,
    bookingId,
    title: job.title,
    link,
    kind,
    slots,
    due: kind === 'deadline' ? Date.parse(job.deadline!) : null,
    multiDay: !!job.endAt,
    days: slots.length || 1,
    statusLabel,
    otherName,
    isDemo: job.isDemo,
    remote: job.mode === 'remote',
    done,
    scheduleType: job.scheduleType,
  };
}

/** Jobs you posted (open or booked) and jobs you were booked for. Cancelled/withdrawn jobs are left out. */
export function buildCalendar(hiring: HiringItem[], working: WorkingItem[]): CalendarEntry[] {
  const out: CalendarEntry[] = [];
  for (const h of hiring) {
    const b = h.booking && h.booking.status !== 'cancelled' ? h.booking : null;
    if (h.job.status === 'open') out.push(entryFor(h.job, 'hiring', null, `/manage/${h.job.id}`, 'Open · not booked yet', null, false));
    else if (b) {
      const done = b.status === 'completed';
      out.push(entryFor(h.job, 'hiring', b.id, `/booking/${b.id}`, done ? 'Completed' : 'Booked', h.worker?.name ?? null, done));
    }
  }
  for (const w of working) {
    const b = w.booking && w.booking.status !== 'cancelled' ? w.booking : null;
    if (w.application.status !== 'selected' || !b) continue;
    const done = b.status === 'completed';
    out.push(entryFor(w.job, 'working', b.id, `/booking/${b.id}`, done ? 'Completed' : 'Booked', w.customer.name, done));
  }
  return out;
}

export function filterRole(entries: CalendarEntry[], f: 'all' | CalendarRole) {
  return f === 'all' ? entries : entries.filter((e) => e.role === f);
}

export const dayKey = (t: number | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Which roles have something on each day (for the dots under the month grid). */
export function dayMarkers(entries: CalendarEntry[]): Map<string, { hiring: number; working: number }> {
  const m = new Map<string, { hiring: number; working: number }>();
  const add = (t: number, role: CalendarRole) => {
    const k = dayKey(t);
    const v = m.get(k) ?? { hiring: 0, working: 0 };
    v[role] += 1;
    m.set(k, v);
  };
  for (const e of entries) {
    for (const s of e.slots) add(s.start, e.role);
    if (e.due != null) add(e.due, e.role);
  }
  return m;
}

/** Entries happening on a given day, in time order. */
export function entriesOn(entries: CalendarEntry[], day: Date): { entry: CalendarEntry; at: number; dayIndex: number }[] {
  const k = dayKey(day);
  const out: { entry: CalendarEntry; at: number; dayIndex: number }[] = [];
  for (const e of entries) {
    e.slots.forEach((s, i) => {
      if (dayKey(s.start) === k) out.push({ entry: e, at: s.start, dayIndex: i });
    });
    if (e.due != null && dayKey(e.due) === k) out.push({ entry: e, at: e.due, dayIndex: 0 });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Upcoming (not finished, not yet ended) dated entries, soonest first. */
export function upcoming(entries: CalendarEntry[], now = Date.now()): { entry: CalendarEntry; at: number }[] {
  return entries
    .filter((e) => !e.done && e.kind !== 'unscheduled')
    .map((e) => {
      const next = e.kind === 'deadline' ? e.due! : (e.slots.find((s) => s.end > now)?.start ?? null);
      return next != null && (e.kind === 'timed' || next > now) ? { entry: e, at: next } : null;
    })
    .filter((x): x is { entry: CalendarEntry; at: number } => !!x)
    .sort((a, b) => a.at - b.at);
}

export function unscheduled(entries: CalendarEntry[]) {
  return entries.filter((e) => e.kind === 'unscheduled' && !e.done);
}

/**
 * Other active, timed commitments that overlap the given job's time.
 * Used to warn — never to block — when applying for or booking a job.
 */
export function findConflicts(
  job: Pick<JobSummary, 'id' | 'scheduleType' | 'scheduledAt' | 'endAt' | 'dailyMinutes' | 'durationMinutes'>,
  entries: CalendarEntry[],
): CalendarEntry[] {
  const mine = jobSlots(job);
  if (!mine.length) return [];
  return entries.filter(
    (e) => e.jobId !== job.id && !e.done && e.bookingId != null && e.slots.some((s) => mine.some((m) => m.start < s.end && s.start < m.end)),
  );
}

/** Keys of entries that overlap another active booked entry (shown with a warning in the calendar). */
export function overlappingKeys(entries: CalendarEntry[]): Set<string> {
  const active = entries.filter((e) => !e.done && e.bookingId && e.slots.length);
  const keys = new Set<string>();
  for (let i = 0; i < active.length; i++)
    for (let j = i + 1; j < active.length; j++)
      if (active[i].slots.some((a) => active[j].slots.some((b) => a.start < b.end && b.start < a.end))) {
        keys.add(active[i].key);
        keys.add(active[j].key);
      }
  return keys;
}

/** Month grid: weeks starting on Monday, with leading/trailing days from neighbouring months. */
export function monthGrid(year: number, month: number): Date[][] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const start = new Date(year, month, 1 - offset);
  const weeks: Date[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: Date[] = [];
    for (let d = 0; d < 7; d++) week.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d));
    if (w >= 4 && week[0].getMonth() !== month) break;
    weeks.push(week);
  }
  return weeks;
}
