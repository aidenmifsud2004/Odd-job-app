import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Header, Icon, Notice, Screen, Section, Text, useFeedback } from '../components/ui';
import { PALETTES, TEXT_SCALE, TEXT_SIZE_OPTIONS, THEME_OPTIONS, resolveTheme, type TextSize, type ThemePreference } from '../theme/palettes';
import { canChangeAppearance, savePrefs, systemPrefersDark } from '../theme/prefs';
import { appearance, colors, radius, spacing } from '../theme/tokens';

/** Profile → Settings → Appearance & text size. Saved on this device; applying restyles the whole app. */
export default function AppearanceScreen() {
  const fb = useFeedback();
  const [applying, setApplying] = useState(false);
  const current = appearance.prefs;
  const editable = canChangeAppearance();

  const apply = async (next: Partial<typeof current>, label: string) => {
    if (applying) return;
    const merged = { ...current, ...next };
    if (merged.theme === current.theme && merged.textSize === current.textSize) return;
    setApplying(true);
    fb.toast(`${label} — applying…`, { icon: 'color-palette-outline', tone: 'info' });
    setTimeout(() => savePrefs(merged), 350);
  };

  return (
    <Screen header={<Header title="Appearance & text size" />}>
      {!editable ? (
        <Notice tone="warning" icon="phone-portrait-outline">
          In this version, themes and text sizes can be changed in the web app (the home-screen version). Here, Odd Job follows your phone’s light or dark setting.
        </Notice>
      ) : null}

      <Section title="Theme">
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          {THEME_OPTIONS.map((o) => (
            <ThemeOption key={o.id} id={o.id} name={o.name} description={o.description} selected={current.theme === o.id} disabled={!editable || applying} onPress={() => apply({ theme: o.id }, o.name)} />
          ))}
        </View>
      </Section>

      <Section title="Text size">
        <Text variant="caption">Makes text larger everywhere in Odd Job. Your browser’s or phone’s own zoom still works too.</Text>
        <View style={styles.sizes} accessibilityRole="radiogroup">
          {TEXT_SIZE_OPTIONS.map((o) => (
            <SizeOption key={o.id} id={o.id} name={o.name} selected={current.textSize === o.id} disabled={!editable || applying} onPress={() => apply({ textSize: o.id }, `${o.name} text`)} />
          ))}
        </View>
      </Section>

      <Text variant="caption" style={{ marginTop: spacing.xl }}>
        These settings are saved on this device only. Your jobs, messages and drafts are not affected.
      </Text>
    </Screen>
  );
}

function ThemeOption({ id, name, description, selected, disabled, onPress }: { id: ThemePreference; name: string; description: string; selected: boolean; disabled: boolean; onPress: () => void }) {
  const p = PALETTES[resolveTheme(id, systemPrefersDark())];
  const light = PALETTES.lavender;
  const dark = PALETTES.dark;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`${name}. ${description}`}
      testID={`theme-${id}`}
      style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && { backgroundColor: colors.surfacePressed }]}
    >
      {id === 'system' ? (
        <View style={[styles.preview, { flexDirection: 'row', overflow: 'hidden', padding: 0 }]}>
          <MiniPreview p={light} half />
          <MiniPreview p={dark} half />
        </View>
      ) : (
        <MiniPreview p={p} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{name}</Text>
        <Text variant="caption">{description}</Text>
      </View>
      <Icon name={selected ? 'radio-button-on' : 'radio-button-off'} size={24} color={selected ? colors.primary : colors.textMuted} />
    </Pressable>
  );
}

/** A tiny screen drawn in the theme's own colours: page, card, text lines and a button. */
function MiniPreview({ p, half }: { p: (typeof PALETTES)['lavender']; half?: boolean }) {
  return (
    <View style={[half ? styles.half : styles.preview, { backgroundColor: p.background, borderColor: p.border }]} importantForAccessibility="no-hide-descendants">
      <View style={[styles.previewCard, { backgroundColor: p.surface, borderColor: p.border }]}>
        <View style={[styles.line, { backgroundColor: p.text, width: '80%' }]} />
        <View style={[styles.line, { backgroundColor: p.textSecondary, width: '55%' }]} />
      </View>
      <View style={[styles.previewBtn, { backgroundColor: p.primary }]} />
    </View>
  );
}

function SizeOption({ id, name, selected, disabled, onPress }: { id: TextSize; name: string; selected: boolean; disabled: boolean; onPress: () => void }) {
  // Show the real size each option gives (relative to the base body size).
  const sample = Math.round(16 * TEXT_SCALE[id]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`${name} text`}
      testID={`text-size-${id}`}
      style={({ pressed }) => [styles.size, selected && styles.optionSelected, pressed && { backgroundColor: colors.surfacePressed }]}
    >
      <Text style={{ fontSize: sample + 6, fontWeight: '700', color: colors.text }} allowFontScaling={false}>Aa</Text>
      <Text variant="label" color={selected ? colors.primaryDark : colors.textSecondary} align="center">{name}</Text>
      {selected ? <Icon name="checkmark-circle" size={18} color={colors.primary} /> : <View style={{ height: 18 }} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.selectedSurface },
  preview: { width: 64, height: 64, borderRadius: radius.md, borderWidth: 1, padding: 6, gap: 5 },
  half: { flex: 1, padding: 4, gap: 4 },
  previewCard: { flex: 1, borderRadius: 6, borderWidth: 1, padding: 4, gap: 4, justifyContent: 'center' },
  line: { height: 4, borderRadius: 2 },
  previewBtn: { height: 10, borderRadius: 5 },
  sizes: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  size: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4, minHeight: 110, paddingVertical: spacing.md, paddingHorizontal: 4, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});

