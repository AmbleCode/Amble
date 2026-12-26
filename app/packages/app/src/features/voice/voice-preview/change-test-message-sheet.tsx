import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import {
  parseTestMessageDraft,
  resolveTestMessage,
  TEST_MESSAGE_MAX_LENGTH,
  useVoiceTestMessage,
  useVoiceTestMessageStore,
} from "./test-message";

export interface ChangeTestMessageSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Mounts the editor fresh for each open, so background updates never rewrite a draft. */
export function ChangeTestMessageSheet({ visible, onClose }: ChangeTestMessageSheetProps) {
  if (!visible) return null;
  return <ChangeTestMessageEditor onClose={onClose} />;
}

function ChangeTestMessageEditor({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const current = useVoiceTestMessage();
  const savedRaw = useVoiceTestMessageStore((state) => state.message);
  const setMessage = useVoiceTestMessageStore((state) => state.setMessage);
  // The draft starts from what is saved at open and is never re-synced afterwards.
  const [initial] = useState(current);
  const [draft, setDraft] = useState(initial);
  const input = useRef<EditingTextInputHandle | null>(null);

  useEffect(() => {
    const id = setTimeout(() => input.current?.focus(), 50);
    return () => clearTimeout(id);
  }, []);

  const parsed = parseTestMessageDraft(draft);
  const length = draft.trim().length;
  const overCap = !parsed.ok;
  const unchanged = parsed.ok && resolveTestMessage(parsed.value) === current;
  const canSave = parsed.ok && !unchanged;

  const save = useCallback(() => {
    const result = parseTestMessageDraft(input.current?.getText() ?? draft);
    if (!result.ok) return;
    if (resolveTestMessage(result.value) !== current) setMessage(result.value);
    onClose();
  }, [current, draft, onClose, setMessage]);

  const reset = useCallback(() => {
    setMessage(null);
    onClose();
  }, [onClose, setMessage]);

  const onKeyPress = useCallback(
    (event: { nativeEvent: { key?: string; ctrlKey?: boolean; metaKey?: boolean } }) => {
      const { key, ctrlKey, metaKey } = event.nativeEvent;
      if (key === "Enter" && (ctrlKey || metaKey)) save();
    },
    [save],
  );

  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button
          variant="ghost"
          size="sm"
          onPress={reset}
          disabled={savedRaw === null}
          testID="voice-test-message-reset"
        >
          {t("voicePreview.testMessage.reset")}
        </Button>
        <View style={styles.footerEnd}>
          <Button variant="outline" size="sm" onPress={onClose} testID="voice-test-message-cancel">
            {t("common.actions.cancel")}
          </Button>
          <Button
            variant="default"
            size="sm"
            onPress={save}
            disabled={!canSave}
            testID="voice-test-message-save"
          >
            {t("common.actions.save")}
          </Button>
        </View>
      </View>
    ),
    [reset, savedRaw, onClose, save, canSave, t],
  );

  let note = "";
  if (overCap) note = t("voicePreview.testMessage.tooLong", { max: TEST_MESSAGE_MAX_LENGTH });
  else if (length === 0) note = t("voicePreview.testMessage.usesDefault");

  return (
    <AdaptiveModalSheet
      visible
      header={{ title: t("voicePreview.testMessage.title") }}
      footer={footer}
      onClose={onClose}
      desktopMaxWidth={480}
      snapPoints={["55%", "90%"]}
      testID="voice-test-message-sheet"
    >
      <View style={styles.body}>
        <FormTextInput
          ref={input}
          testID="voice-test-message-input"
          accessibilityLabel={t("voicePreview.testMessage.field")}
          multiline
          initialValue={initial}
          onChangeText={setDraft}
          onKeyPress={onKeyPress}
          style={styles.input}
        />
        <View style={styles.meta}>
          <Text
            style={overCap ? styles.error : styles.hint}
            testID="voice-test-message-note"
            accessibilityRole={overCap ? "alert" : undefined}
          >
            {note}
          </Text>
          <Text style={overCap ? styles.error : styles.hint} testID="voice-test-message-counter">
            {t("voicePreview.testMessage.counter", { length, max: TEST_MESSAGE_MAX_LENGTH })}
          </Text>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  input: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    minHeight: 120,
    textAlignVertical: "top",
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  meta: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[2] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  footer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  footerEnd: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
}));
