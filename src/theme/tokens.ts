/**
 * Odd Job design tokens. See DESIGN_SYSTEM.md.
 *
 * Colours come from the theme the person chose (src/theme/palettes.ts) and font
 * sizes from their text size setting. Both are resolved once, before any screen
 * is created — never hard-code colours in screens, always use `colors.*`, and
 * use `fs()` for any literal font size so it follows the text size setting.
 */
import { Platform } from 'react-native';
import { PALETTES, TEXT_SCALE, resolveTheme, type Palette } from './palettes';
import { readPrefs, systemPrefersDark } from './prefs';

export const appearance = (() => {
  const prefs = readPrefs();
  const themeId = resolveTheme(prefs.theme, systemPrefersDark());
  return { prefs, themeId, scale: TEXT_SCALE[prefs.textSize] };
})();

export const colors: Palette = PALETTES[appearance.themeId];

/** Scale a font size (or line height) by the chosen text size. */
export const fs = (n: number) => Math.round(n * appearance.scale);

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Base sizes were raised in Beta 2.0 (body 15 → 16, captions 13 → 14) for readability. */
const BASE = { xs: 12, sm: 14, md: 16, lg: 18, xl: 21, xxl: 25, display: 31 };

export const font = {
  family: Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' }),
  size: Object.fromEntries(Object.entries(BASE).map(([k, v]) => [k, fs(v)])) as typeof BASE,
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700' } as const,
  lineHeight: { tight: 1.2, normal: 1.4 },
} as const;

const rgba = (a: number) => `rgba(${colors.shadowRgb},${a})`;

export const shadow = {
  card: Platform.select({
    ios: { shadowColor: `rgb(${colors.shadowRgb})`, shadowOpacity: colors.isDark ? 0.3 : 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
    android: { elevation: 1 },
    default: { boxShadow: `0 2px 10px ${rgba(colors.isDark ? 0.35 : 0.06)}` },
  }) as object,
  raised: Platform.select({
    ios: { shadowColor: `rgb(${colors.shadowRgb})`, shadowOpacity: colors.isDark ? 0.5 : 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
    android: { elevation: 6 },
    default: { boxShadow: `0 6px 18px ${rgba(colors.isDark ? 0.55 : 0.18)}` },
  }) as object,
  bar: Platform.select({ web: { boxShadow: `0 -2px 12px ${rgba(colors.isDark ? 0.4 : 0.05)}` }, default: {} }) as object,
};

/** Minimum comfortable touch target (WCAG 2.2 target size; Apple recommends 44 pt). */
export const touch = { min: 44 } as const;

export const theme = { colors, spacing, radius, font, shadow, touch };
export type Theme = typeof theme;
