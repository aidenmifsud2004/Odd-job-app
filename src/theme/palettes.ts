/**
 * Odd Job colour themes.
 *
 * Plain data (no React Native imports) so `npm run test:a11y` can check every
 * pair of colours the app actually uses against WCAG 2.2 AA, and simulate
 * colour-vision deficiencies. Change a colour here, then run that check.
 *
 * Naming: `onX` is the text/icon colour drawn on top of `X`.
 */

export type ThemeId = 'lavender' | 'dark' | 'sage' | 'contrast';
export type ThemePreference = ThemeId | 'system';
export type TextSize = 'standard' | 'large' | 'xlarge';

export interface Palette {
  isDark: boolean;
  /** Page background (lavender in the default theme). */
  background: string;
  /** Pressed / inset areas, segmented controls. */
  backgroundDeep: string;
  /** Cards, sheets, the tab bar. */
  surface: string;
  /** Pressed card, unread rows. */
  surfacePressed: string;
  /** Text boxes. */
  field: string;
  /** Main buttons, selected chips, the Post a job button. */
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  /** Prices, links and emphasis on light surfaces (accent text). */
  primaryDark: string;
  /** Soft fills: secondary buttons, selected rows, icon circles. */
  primarySoft: string;
  primarySoftPressed: string;
  /** Selected option cards. */
  selectedSurface: string;
  secondary: string;
  text: string;
  textSecondary: string;
  /** Captions and placeholders (still ≥ 4.5:1). */
  textMuted: string;
  /** Decorative dividers. */
  border: string;
  /** Boundaries that identify controls (text boxes, outline buttons): ≥ 3:1. */
  borderStrong: string;
  success: string;
  successSoft: string;
  onSuccess: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  dangerSoftPressed: string;
  /** Neutral badge fill. */
  neutralSoft: string;
  /** Muted badge fill. */
  mutedSoft: string;
  /** Toast background and text. */
  toast: string;
  onToast: string;
  toastErrorIcon: string;
  /** Time stamps inside your own (primary-coloured) chat bubbles. */
  bubbleMeta: string;
  overlay: string;
  /** Small dark circle behind icons drawn over photos, and the icon on it. */
  scrim: string;
  onScrim: string;
  /** "r,g,b" used for soft shadows. */
  shadowRgb: string;
  /** Background tints for initials avatars. */
  avatarTints: string[];
}

const lavender: Palette = {
  isDark: false,
  background: '#EAE4F6',
  backgroundDeep: '#E1D9F0',
  surface: '#F7F4FC',
  surfacePressed: '#EFE9F8',
  field: '#FFFFFF',
  primary: '#7461A3',
  primaryPressed: '#635190',
  onPrimary: '#FFFFFF',
  primaryDark: '#58468A',
  primarySoft: '#DDD3EF',
  primarySoftPressed: '#D1C5E8',
  selectedSurface: '#F1EBFB',
  secondary: '#A99AC8',
  text: '#30263E',
  textSecondary: '#5E5070',
  textMuted: '#685B7B',
  border: '#D8CFE8',
  borderStrong: '#827496',
  success: '#356247',
  successSoft: '#DCEBE2',
  onSuccess: '#FFFFFF',
  warning: '#6E521D',
  warningSoft: '#F1E7D3',
  danger: '#8C3A49',
  dangerSoft: '#F3DDE1',
  dangerSoftPressed: '#EBCBD2',
  neutralSoft: '#E6E0F0',
  mutedSoft: '#ECE8F2',
  toast: '#30263E',
  onToast: '#FFFFFF',
  toastErrorIcon: '#F3C9D1',
  bubbleMeta: '#F6F2FC',
  overlay: 'rgba(48, 38, 62, 0.38)',
  onScrim: '#FFFFFF',
  scrim: 'rgba(48, 38, 62, 0.72)',
  shadowRgb: '48,38,62',
  avatarTints: ['#CFC3E6', '#D9CDE9', '#C6BBDF', '#E0D4EC', '#CBC6E4', '#D6C7E3'],
};

const dark: Palette = {
  isDark: true,
  background: '#17131E',
  backgroundDeep: '#100D16',
  surface: '#221D2B',
  surfacePressed: '#2C2637',
  field: '#1B1724',
  primary: '#B7A4E6',
  primaryPressed: '#A592D8',
  onPrimary: '#1A1326',
  primaryDark: '#CBBCF2',
  primarySoft: '#372E4B',
  primarySoftPressed: '#43395A',
  selectedSurface: '#2E2640',
  secondary: '#8C7CB0',
  text: '#F2EDF9',
  textSecondary: '#C9BFD9',
  textMuted: '#B1A6C4',
  border: '#352F42',
  borderStrong: '#7F7394',
  success: '#93CFA9',
  successSoft: '#1D3227',
  onSuccess: '#10281A',
  warning: '#E6C384',
  warningSoft: '#372D18',
  danger: '#F2A3B1',
  dangerSoft: '#3C2128',
  dangerSoftPressed: '#4A2A32',
  neutralSoft: '#2F2939',
  mutedSoft: '#2A2433',
  toast: '#EDE7F7',
  onToast: '#1E1828',
  toastErrorIcon: '#8C3A49',
  bubbleMeta: '#3B2E57',
  overlay: 'rgba(5, 3, 9, 0.62)',
  onScrim: '#FFFFFF',
  scrim: 'rgba(10, 7, 15, 0.75)',
  shadowRgb: '0,0,0',
  avatarTints: ['#3E3352', '#45395B', '#3A3150', '#4A3D5E', '#3D3757', '#463A56'],
};

const sage: Palette = {
  isDark: false,
  background: '#E5ECE3',
  backgroundDeep: '#D9E3D6',
  surface: '#F5F8F3',
  surfacePressed: '#EBF1E9',
  field: '#FFFFFF',
  primary: '#4B6A54',
  primaryPressed: '#3E5A46',
  onPrimary: '#FFFFFF',
  primaryDark: '#3B5644',
  primarySoft: '#D2E0D2',
  primarySoftPressed: '#C3D5C4',
  selectedSurface: '#E9F1E8',
  secondary: '#8FA894',
  text: '#1F2B23',
  textSecondary: '#4A5A4F',
  textMuted: '#536357',
  border: '#CAD7C8',
  borderStrong: '#6F8474',
  success: '#2D6446',
  successSoft: '#D5EADC',
  onSuccess: '#FFFFFF',
  warning: '#6F521B',
  warningSoft: '#F0E7D2',
  danger: '#8E3845',
  dangerSoft: '#F2DDE0',
  dangerSoftPressed: '#E9CBD0',
  neutralSoft: '#DFE7DD',
  mutedSoft: '#E6ECE4',
  toast: '#1F2B23',
  onToast: '#FFFFFF',
  toastErrorIcon: '#F3C9D1',
  bubbleMeta: '#E4EEE5',
  overlay: 'rgba(31, 43, 35, 0.38)',
  onScrim: '#FFFFFF',
  scrim: 'rgba(31, 43, 35, 0.72)',
  shadowRgb: '31,43,35',
  avatarTints: ['#C7D8C8', '#D3E1D1', '#BFD2C2', '#D9E5D6', '#C5D6CC', '#CFDDC9'],
};

const contrast: Palette = {
  isDark: false,
  background: '#FFFFFF',
  backgroundDeep: '#ECE8F3',
  surface: '#FFFFFF',
  surfacePressed: '#EFEBF6',
  field: '#FFFFFF',
  primary: '#36196E',
  primaryPressed: '#250D52',
  onPrimary: '#FFFFFF',
  primaryDark: '#2A1159',
  primarySoft: '#E4DAF6',
  primarySoftPressed: '#D3C5EF',
  selectedSurface: '#EDE5FB',
  secondary: '#5B4791',
  text: '#000000',
  textSecondary: '#1E1826',
  textMuted: '#2E2738',
  border: '#5C5468',
  borderStrong: '#000000',
  success: '#08592B',
  successSoft: '#DFF2E5',
  onSuccess: '#FFFFFF',
  warning: '#5E4100',
  warningSoft: '#FFF0C7',
  danger: '#9B001B',
  dangerSoft: '#FDE0E5',
  dangerSoftPressed: '#F8C8D1',
  neutralSoft: '#ECE8F3',
  mutedSoft: '#F0EDF5',
  toast: '#000000',
  onToast: '#FFFFFF',
  toastErrorIcon: '#FFB3C0',
  bubbleMeta: '#FFFFFF',
  overlay: 'rgba(0, 0, 0, 0.55)',
  onScrim: '#FFFFFF',
  scrim: 'rgba(0, 0, 0, 0.8)',
  shadowRgb: '0,0,0',
  avatarTints: ['#E4DAF6', '#DCD0F2', '#E9E1F8', '#D8CCEF', '#E1D7F4', '#EAE3F7'],
};

export const PALETTES: Record<ThemeId, Palette> = { lavender, dark, sage, contrast };

export const THEME_OPTIONS: { id: ThemePreference; name: string; description: string }[] = [
  { id: 'lavender', name: 'Classic lavender', description: 'The original Odd Job look.' },
  { id: 'dark', name: 'Dark', description: 'Deep charcoal-purple with soft lavender accents.' },
  { id: 'sage', name: 'Sage green', description: 'Calm muted greens on neutral backgrounds.' },
  { id: 'contrast', name: 'High contrast', description: 'Black text, strong outlines, deep purple buttons.' },
  { id: 'system', name: 'Match my phone', description: 'Classic lavender by day, Dark when your phone uses dark mode.' },
];

/** Multipliers applied to every font size. "Standard" is already larger than Beta 1. */
export const TEXT_SCALE: Record<TextSize, number> = { standard: 1, large: 1.15, xlarge: 1.3 };

export const TEXT_SIZE_OPTIONS: { id: TextSize; name: string }[] = [
  { id: 'standard', name: 'Standard' },
  { id: 'large', name: 'Large' },
  { id: 'xlarge', name: 'Extra large' },
];

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ThemeId {
  if (pref === 'system') return systemDark ? 'dark' : 'lavender';
  return PALETTES[pref] ? pref : 'lavender';
}
