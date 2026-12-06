import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, Header, Icon, Input, Notice, Screen, Text, useFeedback } from '../../components/ui';
import type { AttachmentInput } from '../../domain/types';
import { backend } from '../../services/backend';
import { friendlyError } from '../../services/backend/errors';
import { pickFile } from '../../services/media';
import { colors, spacing } from '../../theme/tokens';

const REASONS = ['Work not completed', 'Work not as described', 'Didn’t show up', 'Payment disagreement', 'Safety concern', 'Something else'];

export default function DisputeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fb = useFeedback();
  const [reason, setReason] = useState<string | null>(null);
  const [desc, setDesc] = useState('');
  const [file, setFile] = useState<AttachmentInput | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!reason) return fb.toast('Please choose a reason', { tone: 'error' });
    const ok = await fb.confirm({ title: 'Raise a dispute?', message: 'Payment release will be paused and both of you will be notified. Odd Job will review and decide on a refund, release or settlement.', confirmLabel: 'Raise dispute', destructive: true });
    if (!ok) return;
    setBusy(true);
    try {
      await backend.raiseDispute(id, { reason, description: desc.trim() || null, attachment: file });
      fb.toast('Dispute raised — payment paused');
      router.back();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<Header title="Raise a dispute" />} footer={<Button title="Raise dispute" variant="danger" size="lg" full loading={busy} onPress={submit} testID="submit-dispute" />}>
      <View style={{ gap: spacing.lg }}>
        <Text variant="title">What went wrong?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {REASONS.map((r) => <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} testID={`reason-${r}`} />)}
        </View>
        <Input label="Tell us more (optional)" value={desc} onChangeText={setDesc} multiline maxLength={1000} counter placeholder="Describe what happened" />
        {file ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="document-attach-outline" size={20} color={colors.primary} />
            <Text style={{ flex: 1 }} numberOfLines={1}>{file.name}</Text>
            <Button title="Remove" variant="ghost" size="sm" onPress={() => setFile(null)} />
          </View>
        ) : (
          <Button title="Add supporting photo or file" icon="attach-outline" variant="outline" onPress={async () => { try { setFile(await pickFile()); } catch (e) { fb.toast(friendlyError(e), { tone: 'error' }); } }} />
        )}
        <Notice icon="pause-circle-outline">While a dispute is open, the 48-hour automatic release is paused. Try messaging first — many issues are quickly sorted.</Notice>
      </View>
    </Screen>
  );
}
