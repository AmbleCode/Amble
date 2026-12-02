import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { ChangeTestMessageSheet } from "./change-test-message-sheet";
import { useVoiceTestMessage } from "./test-message";

/** Shows the message the preview speaks and opens the editor. Mount inside a SettingsCard. */
export function ChangeTestMessageRow() {
  const { t } = useTranslation();
  const message = useVoiceTestMessage();
  const [open, setOpen] = useState(false);
  const button = useRef<View | null>(null);
  const wasOpen = useRef(false);

  // Focus goes back to the button once the editor closes.
  useEffect(() => {
    if (wasOpen.current && !open) {
      const node = button.current as unknown as { focus?: () => void } | null;
      node?.focus?.();
    }
    wasOpen.current = open;
  }, [open]);

  const close = useCallback(() => setOpen(false), []);
  const show = useCallback(() => setOpen(true), []);

  return (
    <>
      <SettingsRow
        label={t("voicePreview.testMessage.label")}
        hint={message}
        testID="voice-test-message-row"
      >
        <Button ref={button} variant="outline" onPress={show} testID="voice-test-message-change">
          {t("voicePreview.testMessage.change")}
        </Button>
      </SettingsRow>
      <ChangeTestMessageSheet visible={open} onClose={close} />
    </>
  );
}
