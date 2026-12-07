/**
 * Appearance preferences (theme + text size), saved on this device.
 *
 * Styles are created once when the app starts, so preferences must be known
 * *before* any screen loads. On the web (the way Odd Job is shared) they are
 * read synchronously from localStorage at start-up, and changing them reloads
 * the page so every screen picks them up consistently. Saved data (accounts,
 * jobs, drafts) lives under different keys and is never touched.
 *
 * In Expo Go (native), the phone's light/dark setting is followed via
 * "Match my phone", but a chosen theme or text size only applies on the web
 * build for now — see KNOWN_ISSUES.md.
 */
import { Appearance, DevSettings, Platform } from 'react-native';
import { reloadApp } from '../services/lifecycle';
import { TEXT_SCALE, type TextSize, type ThemePreference } from './palettes';

export interface AppearancePrefs {
  theme: ThemePreference;
  textSize: TextSize;
}

export const PREFS_KEY = 'oddjob.appearance.v1';
export const DEFAULT_PREFS: AppearancePrefs = { theme: 'lavender', textSize: 'standard' };

const webStorage = (): Storage | null => {
  try {
    return Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function readPrefs(): AppearancePrefs {
  try {
    const raw = webStorage()?.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<AppearancePrefs>;
    const theme = (['lavender', 'dark', 'sage', 'contrast', 'system'] as const).includes(p.theme as ThemePreference) ? (p.theme as ThemePreference) : DEFAULT_PREFS.theme;
    const textSize = p.textSize && p.textSize in TEXT_SCALE ? p.textSize : DEFAULT_PREFS.textSize;
    return { theme, textSize };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function systemPrefersDark(): boolean {
  try {
    if (Platform.OS === 'web') return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    return Appearance.getColorScheme() === 'dark';
  } catch {
    return false;
  }
}

/** True when preferences can be changed from the app (the web build). */
export const canChangeAppearance = () => !!webStorage();

/** Save and apply. Reloads the app so every screen restyles; nothing else is reset. */
export function savePrefs(next: AppearancePrefs) {
  const s = webStorage();
  if (s) {
    s.setItem(PREFS_KEY, JSON.stringify(next));
    reloadApp();
    return;
  }
  try {
    DevSettings.reload();
  } catch {
    // Not available outside development builds.
  }
}

/** Follow the phone's light/dark switch live when "Match my phone" is chosen (web). */
export function watchSystemAppearance(pref: ThemePreference): () => void {
  if (pref !== 'system' || Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const initial = mq.matches;
  const onChange = () => {
    if (mq.matches !== initial) reloadApp();
  };
  mq.addEventListener?.('change', onChange);
  return () => mq.removeEventListener?.('change', onChange);
}
