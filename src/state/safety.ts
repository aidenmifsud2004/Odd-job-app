/**
 * On-the-job safety tools that stay on this device only.
 *
 * Nothing here is sent to Odd Job or to anyone else automatically: the trusted
 * contact, check-in reminders and the arrived/left log live in local storage.
 * Check-in reminders only appear while the app is open — a closed web app
 * cannot remind anyone, and no one is alerted if a check-in is missed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'oddjob.safety.v1';

export interface TrustedContact {
  name: string;
  phone: string;
}

export interface CheckIn {
  bookingId: string;
  jobTitle: string;
  intervalMinutes: number;
  /** When the next "Are you safe?" prompt is due. */
  nextAt: string;
  /** Set when the prompt has been shown and not yet answered. */
  promptedAt: string | null;
}

export interface SafetyLogEntry {
  type: 'arrived' | 'left' | 'checked_in';
  at: string;
}

export interface SafetyState {
  trustedContact: TrustedContact | null;
  checkIns: Record<string, CheckIn>;
  log: Record<string, SafetyLogEntry[]>;
}

/** A check-in counts as missed when its prompt has gone unanswered this long. */
export const CHECK_IN_GRACE_MINUTES = 5;
export const CHECK_IN_OPTIONS = [30, 60, 120];

let state: SafetyState = { trustedContact: null, checkIns: {}, log: {} };
let loaded = false;
const listeners = new Set<(s: SafetyState) => void>();

export async function loadSafety(): Promise<SafetyState> {
  if (loaded) return state;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      state = { trustedContact: p.trustedContact ?? null, checkIns: p.checkIns ?? {}, log: p.log ?? {} };
    }
  } catch {
    // Unreadable data: start empty rather than crash.
  }
  loaded = true;
  return state;
}

export function getSafety() {
  return state;
}

export function subscribeSafety(fn: (s: SafetyState) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

async function update(fn: (s: SafetyState) => SafetyState) {
  await loadSafety();
  state = fn(state);
  listeners.forEach((l) => l(state));
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable: the in-memory copy still works for this visit.
  }
}

export const setTrustedContact = (c: TrustedContact | null) => update((s) => ({ ...s, trustedContact: c }));

export function startCheckIns(bookingId: string, jobTitle: string, intervalMinutes: number, now = new Date()) {
  const nextAt = new Date(now.getTime() + intervalMinutes * 60000).toISOString();
  return update((s) => ({ ...s, checkIns: { ...s.checkIns, [bookingId]: { bookingId, jobTitle, intervalMinutes, nextAt, promptedAt: null } } }));
}

export function stopCheckIns(bookingId: string) {
  return update((s) => {
    const { [bookingId]: _gone, ...rest } = s.checkIns;
    return { ...s, checkIns: rest };
  });
}

/** "I'm safe": log it and schedule the next reminder. */
export function confirmSafe(bookingId: string, now = new Date()) {
  return update((s) => {
    const c = s.checkIns[bookingId];
    const log = { ...s.log, [bookingId]: [...(s.log[bookingId] ?? []), { type: 'checked_in' as const, at: now.toISOString() }] };
    if (!c) return { ...s, log };
    return { ...s, log, checkIns: { ...s.checkIns, [bookingId]: { ...c, promptedAt: null, nextAt: new Date(now.getTime() + c.intervalMinutes * 60000).toISOString() } } };
  });
}

export function markPrompted(bookingId: string, now = new Date()) {
  return update((s) => {
    const c = s.checkIns[bookingId];
    if (!c || c.promptedAt) return s;
    return { ...s, checkIns: { ...s.checkIns, [bookingId]: { ...c, promptedAt: now.toISOString() } } };
  });
}

export function logSafety(bookingId: string, type: 'arrived' | 'left', now = new Date()) {
  return update((s) => ({ ...s, log: { ...s.log, [bookingId]: [...(s.log[bookingId] ?? []), { type, at: now.toISOString() }] } }));
}

export const isDue = (c: CheckIn, now = new Date()) => Date.parse(c.nextAt) <= now.getTime();
export const isMissed = (c: CheckIn, now = new Date()) => !!c.promptedAt && now.getTime() - Date.parse(c.nextAt) >= CHECK_IN_GRACE_MINUTES * 60000;
