import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { tagLabel } from '../domain/reviewTags';
import type { ProfileDetails } from '../domain/types';
import { colors, radius, spacing, fs } from '../theme/tokens';
import { ReviewList } from './ReviewList';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Icon } from './ui/Icon';
import { SegmentedControl, Section } from './ui/Misc';
import { SmartImage } from './ui/SmartImage';
import { Text } from './ui/Text';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Compact, portfolio-style profile. Optional sections simply don't appear when empty. */
export function ProfileView({ d, own, actions }: { d: ProfileDetails; own?: boolean; actions?: React.ReactNode }) {
  const [tab, setTab] = useState<'worker' | 'customer'>('worker');
  const [showAll, setShowAll] = useState(false);
  const p = d.profile;
  const since = new Date(p.createdAt);
  const reviews = d.reviews.filter((r) => (tab === 'worker' ? r.role === 'customer_to_worker' : r.role === 'worker_to_customer'));
  const shown = showAll ? reviews : reviews.slice(0, 3);
  const hl = (d.highlights ?? []).filter((h) => h.role === (tab === 'worker' ? 'customer_to_worker' : 'worker_to_customer'));

  return (
    <View>
      <View style={styles.head}>
        <Avatar name={p.name} url={p.avatarUrl} size={84} />
        <View style={{ alignItems: 'center', gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text variant="title" align="center">{p.name}</Text>
            {p.isDemo ? <Badge label="Demo" tone="muted" /> : null}
          </View>
          {p.businessName ? <Text variant="bodyStrong" color={colors.primaryDark}>{p.businessName}</Text> : null}
          <Text variant="caption">{[p.locality, `Member since ${MONTHS[since.getMonth()]} ${since.getFullYear()}`].filter(Boolean).join(' · ')}</Text>
        </View>
        {actions}
      </View>

      <View style={styles.tiles}>
        <Tile label="As a worker" rating={d.stats.workerRating.average} count={d.stats.workerRating.count} />
        <Tile label="As a customer" rating={d.stats.customerRating.average} count={d.stats.customerRating.count} />
        <View style={styles.tile}>
          <Text variant="subheading">{d.stats.completedJobs}</Text>
          <Text variant="caption" align="center">Jobs done</Text>
        </View>
      </View>

      {p.bio || own ? (
        <Section title="About">
          <Text variant="body" color={p.bio ? colors.text : colors.textSecondary}>{p.bio || 'Add a short bio so people know a little about you.'}</Text>
          {p.businessInfo ? <Text variant="caption">{p.businessInfo}</Text> : null}
        </Section>
      ) : null}

      {p.skills.length ? (
        <Section title="Skills">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {p.skills.map((s) => <Badge key={s} label={s} tone="primary" />)}
          </View>
        </Section>
      ) : null}

      {d.qualifications.length ? (
        <Section title="Qualifications">
          <Card style={{ gap: spacing.sm }}>
            {d.qualifications.map((q) => (
              <View key={q.id} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
                <Icon name="ribbon-outline" size={18} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{q.title}</Text>
                  <Text variant="caption">{[q.issuer, q.year].filter(Boolean).join(' · ') || 'Self-declared'}</Text>
                </View>
              </View>
            ))}
            <Text variant="caption" style={{ fontSize: fs(13) }}>Qualifications are self-declared and have not been verified by Odd Job.</Text>
          </Card>
        </Section>
      ) : null}

      {d.portfolio.length ? (
        <Section title="Portfolio">
          <View style={styles.grid}>
            {d.portfolio.map((it) => (
              <View key={it.id} style={styles.pItem}>
                <SmartImage uri={it.photoUrl} style={styles.pImg} label={it.title} />
                <Text variant="bodyStrong" style={{ fontSize: fs(15) }} numberOfLines={1}>{it.title}</Text>
                {it.description ? <Text variant="caption" numberOfLines={2}>{it.description}</Text> : null}
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Reviews">
        <SegmentedControl options={[{ value: 'worker', label: `As a worker (${d.stats.workerRating.count})` }, { value: 'customer', label: `As a customer (${d.stats.customerRating.count})` }]} value={tab} onChange={(v) => { setTab(v); setShowAll(false); }} />
        {hl.length ? (
          <View style={{ marginTop: spacing.sm, gap: spacing.xs }} testID="profile-highlights">
            <Text variant="label">People often mention</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {hl.map((h) => <Badge key={h.tag} label={`${tagLabel(h.role, h.tag)} · ${h.count}`} tone="primary" icon="thumbs-up-outline" />)}
            </View>
          </View>
        ) : null}
        <View style={{ marginTop: spacing.sm }}>
          <ReviewList reviews={shown} empty={tab === 'worker' ? 'No reviews as a worker yet.' : 'No reviews as a customer yet.'} />
        </View>
        {reviews.length > 3 ? <Button title={showAll ? 'Show fewer' : `Show all ${reviews.length} reviews`} variant="ghost" size="sm" onPress={() => setShowAll(!showAll)} /> : null}
      </Section>
    </View>
  );
}

function Tile({ label, rating, count }: { label: string; rating: number | null; count: number }) {
  return (
    <View style={styles.tile}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {rating != null ? <Icon name="star" size={15} color={colors.primary} /> : null}
        <Text variant="subheading">{rating != null ? rating.toFixed(1) : 'New'}</Text>
      </View>
      <Text variant="caption" align="center">{rating != null ? `${label} · ${count}` : label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.sm },
  tiles: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  tile: { flex: 1, alignItems: 'center', gap: 2, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md, paddingHorizontal: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  pItem: { width: '47%', gap: 4 },
  pImg: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
});
