import { Image, StyleSheet, View } from 'react-native';
import { initials } from '../../domain/format';
import { colors } from '../../theme/tokens';
import { Text } from './Text';

const TINTS = ['#CFC3E6', '#D9CDE9', '#C6BBDF', '#E0D4EC', '#CBC6E4', '#D6C7E3'];

export function Avatar({ name, url, size = 44 }: { name: string; url?: string | null; size?: number }) {
  const tint = TINTS[Math.abs([...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % TINTS.length];
  if (url) {
    return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint }} accessibilityLabel={`${name}'s photo`} />;
  }
  return (
    <View style={[styles.base, { width: size, height: size, borderRadius: size / 2, backgroundColor: tint }]} accessibilityLabel={`${name}'s avatar`}>
      <Text style={{ fontSize: size * 0.36, fontWeight: '700', color: colors.primaryDark }}>{initials(name) || '?'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ base: { alignItems: 'center', justifyContent: 'center' } });
