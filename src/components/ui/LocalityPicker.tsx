import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LOCALITIES } from '../../domain/localities';
import { colors, radius, spacing, fs } from '../../theme/tokens';
import { Icon } from './Icon';
import { Input } from './Input';
import { Sheet } from './Sheet';
import { Text } from './Text';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ħ/gi, 'h').replace(/ġ/gi, 'g').replace(/ż/gi, 'z').toLowerCase();

/** A field that opens a searchable list of Maltese localities. */
export function LocalityField({ value, onChange, label = 'Locality', placeholder = 'Choose a locality', error, allowClear }: { value: string | null; onChange: (v: string | null) => void; label?: string; placeholder?: string; error?: string | null; allowClear?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(() => LOCALITIES.filter((l) => fold(l.name).includes(fold(q.trim()))), [q]);
  return (
    <View>
      {label ? <Text variant="label" style={{ marginBottom: 6 }}>{label}</Text> : null}
      <Pressable onPress={() => setOpen(true)} style={[styles.field, !!error && { borderColor: colors.danger }]} accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? 'not chosen'}`} testID="locality-field">
        <Icon name="location-outline" size={18} color={colors.primary} />
        <Text style={{ flex: 1, fontSize: fs(16) }} color={value ? colors.text : colors.textMuted}>
          {value ?? placeholder}
        </Text>
        <Icon name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
      {error ? <Text variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{error}</Text> : null}
      <Sheet visible={open} onClose={() => setOpen(false)} title="Choose a locality">
        <Input placeholder="Search localities" value={q} onChangeText={setQ} autoCorrect={false} />
        <View style={{ marginTop: spacing.sm }}>
          {allowClear && value ? (
            <Pressable style={styles.row} onPress={() => { onChange(null); setOpen(false); }}>
              <Text color={colors.primaryDark} variant="bodyStrong">Any locality</Text>
            </Pressable>
          ) : null}
          {list.map((l) => (
            <Pressable
              key={l.name}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.backgroundDeep }]}
              onPress={() => {
                onChange(l.name);
                setOpen(false);
                setQ('');
              }}
              accessibilityRole="button"
              testID={`locality-${l.name}`}
            >
              <Text style={{ flex: 1 }}>{l.name}</Text>
              {l.island === 'Gozo' ? <Text variant="caption">Gozo</Text> : null}
              {value === l.name ? <Icon name="checkmark" size={18} color={colors.primary} /> : null}
            </Pressable>
          ))}
          {list.length === 0 ? <Text variant="caption" style={{ padding: spacing.md }}>No localities match “{q}”.</Text> : null}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.md, backgroundColor: colors.field, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 13, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
});
