// The inset, field-first layout follows the .quick rules in src/renderer/src/styles/app.css
// at cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric (MIT).
// See legal/third-party-notices.txt. Amble draws it with its own theme and controls.
import { useCallback, useEffect, useRef, useState } from "react";
import { View, type NativeSyntheticEvent, type TextInputKeyPressEventData } from "react-native";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { AppearanceText as Text } from "@/appearance/text";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { isWeb } from "@/constants/platform";
import { getQuickAskBridge } from "./bridge";

const QuickAskInput = withUnistyles(FormTextInput, (theme: Theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));

/** The whole renderer of the Quick Ask window. It connects to no host; the main window sends. */
export function QuickAskWindow() {
  const { t } = useTranslation();
  const input = useRef<EditingTextInputHandle | null>(null);
  const text = useRef("");
  const sending = useRef(false);
  const [hasQuestion, setHasQuestion] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(false);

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
    setHasQuestion(Boolean(next.trim()));
    setFailed(false);
  }, []);

  const submit = useCallback(async () => {
    const question = text.current.trim();
    const bridge = getQuickAskBridge();
    if (!question || !bridge || sending.current) return;
    sending.current = true;
    setPending(true);
    setFailed(false);
    try {
      await bridge.submit(question);
      text.current = "";
      setHasQuestion(false);
      input.current?.reset();
    } catch {
      setFailed(true);
      input.current?.focus();
    } finally {
      sending.current = false;
      setPending(false);
    }
  }, []);

  const keyPress = useCallback((event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    if (event.nativeEvent.key === "Escape") void getQuickAskBridge()?.hide();
  }, []);

  return (
    <View style={styles.window} testID="quick-ask-window">
      <View style={styles.panel}>
        <View style={[styles.inputRow, focused && styles.focused]}>
          <QuickAskInput
            appearance="flush"
            ref={input}
            autoFocus
            editable={!pending}
            style={styles.field}
            placeholder={t("desktopBackground.quickAsk.placeholder")}
            accessibilityLabel={t("desktopBackground.quickAsk.placeholder")}
            onChangeText={change}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={submit}
            onKeyPress={keyPress}
            testID="quick-ask-input"
          />
          <Button
            size="sm"
            leftIcon={ArrowUp}
            accessibilityLabel={t("composer.input.sendMessage")}
            disabled={!hasQuestion}
            loading={pending}
            onPress={submit}
            testID="quick-ask-submit"
          />
        </View>
        <Text
          accessibilityRole={failed ? "alert" : undefined}
          style={[styles.hint, failed && styles.error]}
        >
          {t(failed ? "desktopBackground.quickAsk.failed" : "desktopBackground.quickAsk.hint")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  window: {
    flex: 1,
    justifyContent: "center",
    padding: theme.spacing[2],
  },
  panel: {
    justifyContent: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.borderAccent,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 48,
    paddingHorizontal: theme.spacing[2],
    backgroundColor: theme.colors.surface0,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
  },
  focused: { borderColor: theme.colors.ring },
  field: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.lg,
    paddingStart: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    // The row carries the focus border. `outlineWidth` alone leaves the browser's own ring.
    ...(isWeb ? ({ outlineStyle: "none" } as object) : null),
  },
  hint: {
    paddingStart: theme.spacing[1],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  error: { color: theme.colors.statusDanger },
}));
