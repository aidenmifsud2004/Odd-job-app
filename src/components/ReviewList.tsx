import { View } from 'react-native';
import { dateShort } from '../domain/format';
import type { PublicReview } from '../domain/types';
import { colors, spacing, fs } from '../theme/tokens';
import { Avatar } from './ui/Avatar';
import { Card } from './ui/Card';
import { Stars } from './ui/Rating';
import { Text } from './ui/Text';

export function ReviewList({ reviews, empty = 'No reviews yet.' }: { reviews: PublicReview[]; empty?: string }) {
  if (!reviews.length) return <Text variant="caption">{empty}</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      {reviews.map((r) => (
        <Card key={r.id} style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Avatar name={r.reviewerName} url={r.reviewerAvatarUrl} size={30} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" style={{ fontSize: fs(15) }}>{r.reviewerName}</Text>
              <Text variant="caption" style={{ fontSize: fs(13) }}>{`${r.jobTitle} · ${dateShort(r.publishedAt)}`}</Text>
            </View>
            <Stars value={r.rating} size={13} />
          </View>
          {r.body ? <Text variant="body" color={colors.text}>{r.body}</Text> : null}
        </Card>
      ))}
    </View>
  );
}
