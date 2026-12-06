import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Header, Input, Notice, Screen, Text, Wordmark } from '../../components/ui';
import { backend, isLocalMode } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { spacing } from '../../theme/tokens';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: typeof errors = {};
    if (name.trim().length < 2) e.name = 'Please enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = 'Please enter a valid email address.';
    if (password.length < 8) e.password = 'Use at least 8 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await backend.signUp({ name: name.trim(), email: email.trim(), password });
    } catch (err) {
      setErrors({ form: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header />} contentStyle={{ maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.lg }}>
        <Wordmark size={30} />
        <View style={{ gap: spacing.xs }}>
          <Text variant="title">Create your account</Text>
          <Text variant="caption">One account to post jobs and to earn. No verification needed during the beta.</Text>
        </View>
        <Input label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="Your name" error={errors.name} testID="register-name" />
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="you@example.com" error={errors.email} testID="register-email" />
        <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="At least 8 characters" error={errors.password} onSubmitEditing={submit} testID="register-password" />
        {errors.form ? <Notice tone="danger" icon="alert-circle-outline">{errors.form}</Notice> : null}
        {isLocalMode ? <Notice icon="phone-portrait-outline">Demo mode: this account is stored on this device only.</Notice> : null}
        <Button title="Create account" size="lg" full loading={busy} onPress={submit} testID="register-submit" />
        <Button title="Already have an account? Log in" variant="ghost" full onPress={() => router.replace('/login')} />
      </View>
    </Screen>
  );
}
