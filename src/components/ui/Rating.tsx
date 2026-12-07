import { Pressable, StyleSheet, View } from 'react-native';
import type { RatingSummary } from '../../domain/types';
import { colors, spacing, fs } from '../../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name={value >= i ? 'star' : value >= i - 0.5 ? 'star-half' : 'star-outline'} size={size} color={colors.primary} />
      ))}
    </View>
  );
}

/** Compact rating: ★ 4.8 (12) — or a "New" label when there are no reviews yet. */
export function RatingPill({ rating, label }: { rating: RatingSummary; label?: string }) {
  if (rating.average == null) {
    return (
      <View style={styles.pill}>
        <Icon name="sparkles-outline" size={13} color={colors.primaryDark} />
        <Text style={styles.text}>{label ? `New ${label.toLowerCase()}` : 'New'}</Text>
      </View>
    );
  }
  return (
    <View style={styles.pill} accessibilityLabel={`${label ?? 'Rating'} ${rating.average} from ${rating.count} reviews`}>
      <Icon name="star" size={13} color={colors.primary} />
      <Text style={styles.text}>
        {rating.average.toFixed(1)}
        <Text style={styles.count}>{` (${rating.count})`}</Text>
        {label ? <Text style={styles.count}>{` · ${label}`}</Text> : null}
      </Text>
    </View>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const labels = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Pressable key={i} onPress={() => onChange(i)} accessibilityRole="button" accessibilityLabel={`${i} star${i > 1 ? 's' : ''}`} hitSlop={4} testID={`star-${i}`}>
            <Icon name={value >= i ? 'star' : 'star-outline'} size={38} color={colors.primary} />
          </Pressable>
        ))}
      </View>
      <Text variant="label">{labels[value] || 'Tap to rate'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  text: { fontSize: fs(14), fontWeight: '600', color: colors.text },
  count: { fontWeight: '400', color: colors.textSecondary },
});
