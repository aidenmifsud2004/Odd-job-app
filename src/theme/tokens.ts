/**
 * Odd Job design tokens. See DESIGN_SYSTEM.md.
 * Lavender is the dominant background; muted purple for actions; dark plum for text.
 */
import { Platform } from 'react-native';

export const colors = {
  background: '#EAE4F6', // main lavender background
  backgroundDeep: '#E1D9F0', // pressed / inset areas
  surface: '#F7F4FC', // cards and elevated surfaces
  white: '#FFFFFF',
  primary: '#7863A6', // primary interactive (white text on it: 5.1:1)
  primaryPressed: '#665393',
  primaryDark: '#5A4888', // prices and emphasis on light surfaces
  primarySoft: '#DDD3EF', // selected chips, soft fills
  secondary: '#A99AC8',
  text: '#30263E', // dark plum
  textSecondary: '#645575',
  textMuted: '#6E6182', // placeholders, captions (≥4.5:1 on background and surface)
  border: '#D8CFE8',
  borderStrong: '#C3B6DA',
  // Muted state tones (no bright, saturated colours)
  success: '#3D6A51',
  successSoft: '#DCEBE2',
  warning: '#755720',
  warningSoft: '#F1E7D3',
  danger: '#923F4E',
  dangerSoft: '#F3DDE1',
  overlay: 'rgba(48, 38, 62, 0.38)',
} as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

export const font = {
  family: Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' }),
  size: { xs: 11, sm: 13, md: 15, lg: 17, xl: 20, xxl: 24, display: 30 },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700' } as const,
  lineHeight: { tight: 1.2, normal: 1.4 },
} as const;

export const shadow = {
  card: Platform.select({
    ios: { shadowColor: '#30263E', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
    android: { elevation: 1 },
    default: { boxShadow: '0 2px 10px rgba(48,38,62,0.06)' },
  }) as object,
  raised: Platform.select({
    ios: { shadowColor: '#30263E', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
    android: { elevation: 6 },
    default: { boxShadow: '0 6px 18px rgba(48,38,62,0.18)' },
  }) as object,
};

/** Minimum comfortable touch target. */
export const touch = { min: 44 } as const;

export const theme = { colors, spacing, radius, font, shadow, touch };
export type Theme = typeof theme;
