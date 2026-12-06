import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Header, Input, Screen, Text, Wordmark } from '../../components/ui';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { spacing } from '../../theme/tokens';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    try {
      await backend.signIn({ email, password });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header />} contentStyle={{ maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.lg }}>
        <Wordmark size={30} />
        <Text variant="title">Welcome back</Text>
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="you@example.com" testID="login-email" />
        <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" placeholder="Your password" onSubmitEditing={submit} returnKeyType="go" testID="login-password" error={error} />
        <Button title="Log in" size="lg" full loading={busy} onPress={submit} testID="login-submit" />
        <Button title="New here? Create an account" variant="ghost" full onPress={() => router.replace('/register')} />
      </View>
    </Screen>
  );
}
