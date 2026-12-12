import { useCallback, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { describeLaterWhen, parseLaterWhen, type LaterWhen } from "./later";

/**
 * "Send later" for the message in the composer: a time, a delay, or this chat's usage reset.
 * The message is the draft's own text and is not editable here; the sheet only chooses when.
 */
export function SendLaterSheet({
  visible,
  message,
  onClose,
  onSchedule,
}: {
  visible: boolean;
  message: string;
  onClose: () => void;
  onSchedule: (when: LaterWhen) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [whenText, setWhenText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = Date.now();
  const when = useMemo(() => parseLaterWhen(whenText, now), [whenText, now]);
  const preview = when ? describeLaterWhen(when, now) : null;
  const header = useMemo<SheetHeader>(() => ({ title: t("sendLater.title") }), [t]);
  const firstLine = message.split("\n")[0]?.trim() ?? "";

  const submit = useCallback(() => {
    if (!when || pending || message.trim().length === 0) return;
    void (async () => {
      setPending(true);
      setError(null);
      try {
        await onSchedule(when);
        setWhenText("");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setPending(false);
      }
    })();
  }, [message, onSchedule, pending, when]);

  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button variant="ghost" size="sm" onPress={onClose} testID="send-later-cancel">
          {t("sendLater.cancel")}
        </Button>
        <Button
          variant="default"
          size="sm"
          disabled={!when || pending || message.trim().length === 0}
          onPress={submit}
          testID="send-later-submit"
        >
          {pending ? t("sendLater.scheduling") : t("sendLater.submit")}
        </Button>
      </View>
    ),
    [message, onClose, pending, submit, t, when],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={onClose}
      testID="send-later-sheet"
      desktopMaxWidth={460}
      footer={footer}
    >
      <View style={styles.content}>
        {firstLine ? (
          <Text style={styles.message} numberOfLines={2}>
            {firstLine}
          </Text>
        ) : null}
        <Field
          label={t("sendLater.whenLabel")}
          hint={t("sendLater.whenHint")}
          error={whenText.trim() && !when ? t("sendLater.whenInvalid") : undefined}
        >
          <FormTextInput
            initialValue={whenText}
            onChangeText={setWhenText}
            onSubmitEditing={submit}
            autoFocus
            autoCapitalize="none"
            invalid={Boolean(whenText.trim()) && !when}
            placeholder={t("sendLater.whenPlaceholder")}
            autoCorrect={false}
            accessibilityLabel={t("sendLater.whenLabel")}
            testID="send-later-when"
          />
        </Field>
        {preview ? (
          <Text style={styles.preview} testID="send-later-preview">
            {preview}
          </Text>
        ) : null}
        {error ? (
          <Text style={styles.error} numberOfLines={2}>
            {error}
          </Text>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: {
    gap: theme.spacing[4],
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  preview: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));
