import { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { colors, radius, spacing, fs } from '../../theme/tokens';
import { Text } from './Text';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  helper?: string;
  prefix?: string;
  counter?: boolean;
}

export const Input = forwardRef<TextInputInstance, InputProps>(function Input({ label, error, helper, prefix, counter, style, multiline, maxLength, value, ...rest }, ref) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="label" style={styles.label}>
          {label}
        </Text>
      ) : null}
      <View style={[styles.box, multiline && styles.multiline, focused && styles.focused, !!error && styles.errorBox]}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textMuted}
          {...rest}
          value={value}
          maxLength={maxLength}
          multiline={multiline}
          accessibilityLabel={label ?? rest.placeholder}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, multiline && { textAlignVertical: 'top', minHeight: 96 }, style]}
        />
      </View>
      {error ? (
        <Text variant="caption" color={colors.danger} style={styles.below}>
          {error}
        </Text>
      ) : helper || (counter && maxLength) ? (
        <View style={[styles.below, { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }]}>
          <Text variant="caption" style={{ flex: 1 }}>
            {helper ?? ''}
          </Text>
          {counter && maxLength ? <Text variant="caption">{`${value?.length ?? 0}/${maxLength}`}</Text> : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 0 },
  label: { marginBottom: 6 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.field,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  multiline: { alignItems: 'flex-start', paddingVertical: spacing.sm },
  focused: { borderColor: colors.primary },
  errorBox: { borderColor: colors.danger },
  prefix: { fontSize: fs(16), color: colors.textSecondary, marginRight: 4, fontWeight: '600' },
  input: { flex: 1, fontSize: fs(16), color: colors.text, paddingVertical: 10, outlineStyle: 'none' } as object,
  below: { marginTop: 6 },
});
