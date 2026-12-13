import { useCallback, useEffect, useRef, useState } from "react";
import {
  Text,
  View,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
} from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import { getQuickAskBridge } from "./bridge";

/** The whole renderer of the Quick Ask window. It connects to no host; the main window sends. */
export function QuickAskWindow() {
  const { t } = useTranslation();
  const input = useRef<EditingTextInputHandle | null>(null);
  const text = useRef("");
  const sending = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(
    () =>
      getQuickAskBridge()?.onShown(() => {
        setFailed(false);
        input.current?.focus();
      }),
    [],
  );

  const change = useCallback((next: string) => {
    text.current = next;
  }, []);

  const submit = useCallback(() => {
    const question = text.current.trim();
    const bridge = getQuickAskBridge();
    if (!question || !bridge || sending.current) return;
    sending.current = true;
    setFailed(false);
    void bridge
      .submit(question)
      .then(() => {
        text.current = "";
        input.current?.reset();
        return null;
      })
      .catch(() => setFailed(true))
      .finally(() => {
        sending.current = false;
      });
  }, []);

  const keyPress = useCallback((event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    if (event.nativeEvent.key === "Escape") void getQuickAskBridge()?.hide();
  }, []);

  return (
    <View style={styles.window} testID="quick-ask-window">
      <EditingTextInput
        ref={input}
        autoFocus
        style={styles.field}
        placeholder={t("desktopBackground.quickAsk.placeholder")}
        accessibilityLabel={t("desktopBackground.quickAsk.placeholder")}
        onChangeText={change}
        onSubmitEditing={submit}
        onKeyPress={keyPress}
        testID="quick-ask-input"
      />
      <Text style={failed ? styles.error : styles.hint}>
        {failed ? t("desktopBackground.quickAsk.failed") : t("desktopBackground.quickAsk.hint")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  window: {
    flex: 1,
    justifyContent: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface0,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
  },
  field: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    paddingVertical: theme.spacing[2],
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
