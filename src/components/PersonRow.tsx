import { Pressable, StyleSheet, View } from 'react-native';
import type { PersonSummary } from '../domain/types';
import { colors, spacing } from '../theme/tokens';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Icon } from './ui/Icon';
import { RatingPill } from './ui/Rating';
import { Text } from './ui/Text';

/** A person with avatar, name and the rating that matters in this context. */
export function PersonRow({ person, role, onPress, caption, size = 48 }: { person: PersonSummary; role: 'worker' | 'customer'; onPress?: () => void; caption?: string; size?: number }) {
  const content = (
    <>
      <Avatar name={person.name} url={person.avatarUrl} size={size} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {person.businessName ? `${person.businessName}` : person.name}
          </Text>
          {person.isDemo ? <Badge label="Demo" tone="muted" small /> : null}
        </View>
        {person.businessName ? <Text variant="caption">{person.name}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' }}>
          <RatingPill rating={role === 'worker' ? person.workerRating : person.customerRating} label={role === 'worker' ? 'Worker' : 'Customer'} />
          {role === 'worker' ? <Text variant="caption">{`${person.completedJobs} job${person.completedJobs === 1 ? '' : 's'} done`}</Text> : null}
        </View>
        {caption ? <Text variant="caption">{caption}</Text> : null}
      </View>
      {onPress ? <Icon name="chevron-forward" size={18} color={colors.textMuted} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${person.name}'s profile`} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md } });
