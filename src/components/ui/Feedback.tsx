/**
 * App-wide confirmation dialogs and toasts.
 * We use our own modal rather than Alert.alert so dialogs look consistent on iOS, Android and web.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow, spacing } from '../../theme/tokens';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Input } from './Input';
import { Text } from './Text';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Ask for a short text (e.g. a reason). Resolves with the text. */
  input?: { label: string; placeholder?: string; minLength?: number };
}

interface FeedbackApi {
  confirm(o: ConfirmOptions): Promise<boolean>;
  prompt(o: ConfirmOptions & { input: NonNullable<ConfirmOptions['input']> }): Promise<string | null>;
  toast(message: string, opts?: { icon?: IconName; tone?: 'success' | 'error' | 'info' }): void;
}

const Ctx = createContext<FeedbackApi | null>(null);
export const useFeedback = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('FeedbackProvider missing');
  return c;
};

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: string | boolean | null) => void }) | null>(null);
  const [text, setText] = useState('');
  const [toast, setToast] = useState<{ message: string; icon: IconName; tone: string; key: number } | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const insets = useSafeAreaInsets();

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve: (v) => resolve(!!v) })), []);
  const prompt = useCallback(
    (o: ConfirmOptions) =>
      new Promise<string | null>((resolve) => {
        setText('');
        setDialog({ ...o, resolve: (v) => resolve(typeof v === 'string' ? v : null) });
      }),
    [],
  );
  const showToast = useCallback((message: string, opts?: { icon?: IconName; tone?: 'success' | 'error' | 'info' }) => {
    const tone = opts?.tone ?? 'success';
    setToast({ message, icon: opts?.icon ?? (tone === 'error' ? 'alert-circle-outline' : tone === 'info' ? 'information-circle-outline' : 'checkmark-circle-outline'), tone, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const t = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setToast(null)), 2600);
    return () => clearTimeout(t);
  }, [toast, opacity]);

  const close = (v: string | boolean | null) => {
    dialog?.resolve(v);
    setDialog(null);
  };
  const needsText = !!dialog?.input;
  const textOk = !needsText || text.trim().length >= (dialog?.input?.minLength ?? 3);

  return (
    <Ctx.Provider value={{ confirm, prompt: prompt as FeedbackApi['prompt'], toast: showToast }}>
      {children}
      <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={() => close(needsText ? null : false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close(needsText ? null : false)} accessibilityLabel="Dismiss" />
          <View style={styles.dialog} accessibilityRole="alert">
            <Text variant="heading">{dialog?.title}</Text>
            {dialog?.message ? <Text variant="body" color={colors.textSecondary}>{dialog.message}</Text> : null}
            {dialog?.input ? (
              <Input label={dialog.input.label} placeholder={dialog.input.placeholder} value={text} onChangeText={setText} multiline maxLength={300} autoFocus />
            ) : null}
            <View style={styles.actions}>
              <Button title={dialog?.cancelLabel ?? 'Cancel'} variant="ghost" onPress={() => close(needsText ? null : false)} style={{ flex: 1 }} />
              <Button
                testID="dialog-confirm"
                title={dialog?.confirmLabel ?? 'Confirm'}
                variant={dialog?.destructive ? 'danger' : 'primary'}
                disabled={!textOk}
                onPress={() => close(needsText ? text.trim() : true)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
      {toast ? (
        <Animated.View pointerEvents="none" style={[styles.toast, { opacity, top: insets.top + spacing.sm }]}>
          <Icon name={toast.icon} size={20} color={toast.tone === 'error' ? colors.toastErrorIcon : colors.onToast} />
          <Text variant="bodyStrong" color={colors.onToast} style={{ flex: 1 }}>
            {toast.message}
          </Text>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 420, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.md, ...shadow.raised },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  toast: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignSelf: 'center',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.toast,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    ...shadow.raised,
  },
});
