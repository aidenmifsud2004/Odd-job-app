/** Formatting helpers: euros, 24-hour time, European dates, British English. */

export function euro(cents: number, opts: { compact?: boolean } = {}): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = opts.compact && frac === 0 ? `€${wholeStr}` : `€${wholeStr}.${frac.toString().padStart(2, '0')}`;
  return negative ? `-${body}` : body;
}

export function duration(minutes: number): string {
  if (minutes < 30) return 'Under 30 min';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h === 1 ? '1 hr' : `${h} hrs`;
  return m ? `${hours} ${m} min` : hours;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => n.toString().padStart(2, '0');

/** 24-hour clock, e.g. 14:05 */
export function time24(iso: string | Date | number): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** European date, e.g. Sat 12 Dec 2026 */
export function dateLong(iso: string | Date | number): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** e.g. 12/12/2026 */
export function dateShort(iso: string | Date | number): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function dateTime(iso: string | Date | number): string {
  return `${dateLong(iso)}, ${time24(iso)}`;
}

/** Short relative timestamp for lists: "now", "5 min", "14:05", "Mon", "12/12/2026". */
export function relativeShort(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  if (d.toDateString() === now.toDateString()) return time24(d);
  if (diff < 6 * 86400) return DAYS[d.getDay()];
  return dateShort(d);
}

export function timeAgo(iso: string, now = new Date()): string {
  const diff = (now.getTime() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  const days = Math.floor(diff / 86400);
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`;
  return dateShort(iso);
}

/** "1 day 4 hrs", "3 hrs 12 min", "8 min" */
export function countdown(untilIso: string, now = new Date()): string {
  let s = Math.max(0, Math.floor((new Date(untilIso).getTime() - now.getTime()) / 1000));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  if (d > 0) return `${d} day${d > 1 ? 's' : ''} ${h} hr${h !== 1 ? 's' : ''}`;
  if (h > 0) return `${h} hr${h !== 1 ? 's' : ''} ${m} min`;
  return `${Math.max(m, 0)} min`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function ratingLabel(avg: number | null): string {
  return avg == null ? 'New' : avg.toFixed(1);
}

/** Elapsed time as a stopwatch, e.g. "1:05:09" (or "5:09" under an hour). */
export function stopwatch(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Elapsed time in words for screen readers and captions, e.g. "1 hour 5 minutes". */
export function elapsedWords(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const parts = [];
  if (h) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
  parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
  return parts.join(' ');
}
