import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, Notice, Text, Wordmark } from '../../components/ui';
import { isLocalMode } from '../../services/backend';
import { colors, spacing } from '../../theme/tokens';

export default function Welcome() {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Wordmark size={44} />
        <Text variant="heading" color={colors.textSecondary} style={{ marginTop: spacing.sm }}>
          A little help. A little extra.
        </Text>
        <View style={styles.points}>
          {[
            { icon: 'hand-left-outline', text: 'Post everyday jobs and choose who helps.' },
            { icon: 'wallet-outline', text: 'Earn extra money doing odd jobs nearby or online.' },
            { icon: 'shield-checkmark-outline', text: 'Payment is secured when you book and released when the job is done.' },
          ].map((p) => (
            <View key={p.text} style={styles.point}>
              <View style={styles.pointIcon}>
                <Icon name={p.icon} size={20} color={colors.primary} />
              </View>
              <Text variant="body" style={{ flex: 1 }}>
                {p.text}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.bottom}>
        <Notice icon="flask-outline">
          {`Private beta. All payments are simulated — no real money is ever charged.${isLocalMode ? ' Demo mode: accounts and data are stored on this device only.' : ''}`}
        </Notice>
        <Button title="Create an account" size="lg" full onPress={() => router.push('/register')} testID="go-register" />
        <Button title="I already have an account" variant="ghost" full onPress={() => router.push('/login')} testID="go-login" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.xl, maxWidth: 560, width: '100%', alignSelf: 'center' },
  top: { flex: 1, justifyContent: 'center' },
  points: { marginTop: spacing.xxxl, gap: spacing.lg },
  point: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pointIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  bottom: { gap: spacing.sm, paddingBottom: spacing.lg },
});
