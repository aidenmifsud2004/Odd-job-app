import { StyleSheet, TextInput, View, type ViewStyle } from 'react-native';
import { colors, fs, radius, spacing } from '../../theme/tokens';
import { IconButton } from './Button';
import { Icon } from './Icon';

/** Rounded search box with a clear button. */
export function SearchField({ value, onChange, placeholder, label, testID, style }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string; testID?: string; style?: ViewStyle }) {
  return (
    <View style={[styles.box, style]}>
      <Icon name="search-outline" size={20} color={colors.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        returnKeyType="search"
        accessibilityLabel={label ?? placeholder}
        testID={testID}
      />
      {value ? <IconButton icon="close-circle" label="Clear search" size={20} color={colors.textMuted} onPress={() => onChange('')} style={{ width: 36, height: 36 }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.field, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, paddingLeft: spacing.lg, paddingRight: spacing.xs, minHeight: 48 },
  input: { flex: 1, minWidth: 0, fontSize: fs(16), color: colors.text, paddingVertical: 10, outlineStyle: 'none' } as object,
});
