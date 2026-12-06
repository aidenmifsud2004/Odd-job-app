import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Header, Icon, Input, Notice, Screen, Text, useFeedback } from '../../components/ui';
import type { AttachmentInput } from '../../domain/types';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { pickFile } from '../../services/media';
import { useApp } from '../../state/AppProvider';
import { colors, spacing } from '../../theme/tokens';

export default function RequestCompletion() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useApp();
  const fb = useFeedback();
  const [note, setNote] = useState('');
  const [file, setFile] = useState<AttachmentInput | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const ok = await fb.confirm({ title: 'Request completion?', message: `The customer will be asked to confirm. If they don’t respond or dispute within ${settings.completionWindowHours} hours, your payment is released automatically.`, confirmLabel: 'Request completion' });
    if (!ok) return;
    setBusy(true);
    try {
      await backend.requestCompletion(id, note.trim() || null, file);
      fb.toast('Completion requested');
      router.back();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header title="Request completion" />} footer={<Button title="Request completion" size="lg" full loading={busy} onPress={submit} testID="submit-completion" />}>
      <View style={{ gap: spacing.lg }}>
        <Text variant="title">Finished the job?</Text>
        <Text variant="body" color={colors.textSecondary}>Let the customer know it’s done. For digital jobs you can attach your work (PDF, images, documents — up to 10 MB).</Text>
        <Input label="Note to the customer (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} counter placeholder="e.g. All assembled and tidied up. Enjoy!" />
        {file ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name={file.kind === 'image' ? 'image-outline' : 'document-attach-outline'} size={20} color={colors.primary} />
            <Text style={{ flex: 1 }} numberOfLines={1}>{file.name}</Text>
            <Button title="Remove" variant="ghost" size="sm" onPress={() => setFile(null)} />
          </View>
        ) : (
          <Button
            title="Attach a deliverable"
            icon="attach-outline"
            variant="outline"
            onPress={async () => {
              try {
                setFile(await pickFile());
              } catch (e) {
                fb.toast(friendlyError(e), { tone: 'error' });
              }
            }}
          />
        )}
        <Notice icon="timer-outline">{`The customer gets ${settings.completionWindowHours} hours to confirm or raise a dispute. After that, your simulated payment is released automatically.`}</Notice>
      </View>
    </Screen>
  );
}
