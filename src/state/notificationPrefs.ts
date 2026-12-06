import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NotificationType } from '../domain/types';

export const PREF_GROUPS: { key: string; label: string; types: NotificationType[] }[] = [
  { key: 'applications', label: 'Applications and offers', types: ['application_new', 'offer_new', 'counteroffer', 'offer_accepted', 'application_declined', 'application_unsuccessful', 'job_updated'] },
  { key: 'bookings', label: 'Bookings and payments', types: ['booking_confirmed', 'payment_confirmed', 'completion_requested', 'completion_reminder', 'payment_released', 'cancellation', 'dispute'] },
  { key: 'messages', label: 'Messages', types: ['message_new'] },
  { key: 'reviews', label: 'Reviews', types: ['review_reminder', 'review_published'] },
];

const KEY = 'oddjob.notificationPrefs';

export async function loadPrefs(): Promise<Record<string, boolean>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function savePrefs(p: Record<string, boolean>) {
  await AsyncStorage.setItem(KEY, JSON.stringify(p));
}

/** Types the user has muted (still recorded, just hidden from the list). */
export function mutedTypes(p: Record<string, boolean>): Set<NotificationType> {
  const s = new Set<NotificationType>();
  for (const g of PREF_GROUPS) if (p[g.key] === false) g.types.forEach((t) => s.add(t));
  return s;
}
