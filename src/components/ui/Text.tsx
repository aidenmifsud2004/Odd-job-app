import { Text as RNText, type TextProps, type TextStyle, StyleSheet } from 'react-native';
import { colors, font, fs } from '../../theme/tokens';

export type TextVariant = 'display' | 'title' | 'heading' | 'subheading' | 'body' | 'bodyStrong' | 'label' | 'caption' | 'price' | 'priceLarge';

const variants: Record<TextVariant, TextStyle> = {
  display: { fontSize: font.size.display, fontWeight: font.weight.bold, letterSpacing: -0.6, color: colors.text },
  title: { fontSize: font.size.xxl, fontWeight: font.weight.bold, letterSpacing: -0.4, color: colors.text },
  heading: { fontSize: font.size.xl, fontWeight: font.weight.semibold, letterSpacing: -0.2, color: colors.text },
  subheading: { fontSize: font.size.lg, fontWeight: font.weight.semibold, color: colors.text },
  body: { fontSize: font.size.md, lineHeight: fs(23), color: colors.text },
  bodyStrong: { fontSize: font.size.md, lineHeight: fs(23), fontWeight: font.weight.semibold, color: colors.text },
  label: { fontSize: font.size.sm, fontWeight: font.weight.semibold, color: colors.textSecondary },
  caption: { fontSize: font.size.sm, lineHeight: fs(20), color: colors.textSecondary },
  price: { fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors.primaryDark, letterSpacing: -0.2 },
  priceLarge: { fontSize: font.size.xxl, fontWeight: font.weight.bold, color: colors.primaryDark, letterSpacing: -0.4 },
};

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: string;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', color, align, style, ...rest }: AppTextProps) {
  return <RNText {...rest} style={[styles.base, variants[variant], color ? { color } : null, align ? { textAlign: align } : null, style]} />;
}

const styles = StyleSheet.create({ base: { fontFamily: font.family } });
