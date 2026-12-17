// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// paused draft chips in src/renderer/src/components/Composer.tsx and PredictiveSettings.tsx.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View, Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { SettingsSelect, SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";
import { DRAFT_PAUSE_DELAYS_MS, type DraftPauseDelayMs } from "./model";

/**
 * Chips shown above the composer when the user pauses typing:
 * continuation chips (`…phrase`) append to the draft; whole-message chips send on tap or edit on long press.
 */
export function DraftGuessesRow({
  next,
  replies,
  onAppend,
  onSend,
  onEdit,
}: {
  next: readonly string[];
  replies: readonly string[];
  onAppend: (words: string) => void;
  onSend: (reply: string) => void;
  onEdit: (reply: string) => void;
}) {
  const { t } = useTranslation();
  if (next.length === 0 && replies.length === 0) return null;
  return (
    <View style={styles.row} testID="draft-guesses" accessibilityLabel={t("draftGuesses.title")}>
      {next.map((words) => (
        <Pressable
          key={`n:${words}`}
          accessibilityRole="button"
          accessibilityLabel={t("draftGuesses.append", { words: words.trim() })}
          onPress={() => onAppend(words)}
          style={({ pressed }) => [
            styles.chip,
            styles.continuationChip,
            pressed && styles.chipPressed,
          ]}
          testID="draft-guess-next"
        >
          <Text style={styles.text} numberOfLines={2}>
            …{words.trim()}
          </Text>
        </Pressable>
      ))}
      {replies.map((reply) => (
        <Pressable
          key={`r:${reply}`}
          accessibilityRole="button"
          accessibilityLabel={t("draftGuesses.send", { reply })}
          accessibilityHint={t("draftGuesses.editHint")}
          onPress={() => onSend(reply)}
          onLongPress={() => onEdit(reply)}
          style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
          testID="draft-guess-reply"
        >
          <Text style={styles.text} numberOfLines={2}>
            {reply}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function DraftGuessesSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const delayOptions = useMemo(
    () =>
      DRAFT_PAUSE_DELAYS_MS.map((ms) => ({
        value: String(ms),
        label: t("draftGuesses.delaySeconds", {
          seconds: (ms / 1000).toString(),
        }),
      })),
    [t],
  );
  return (
    <>
      <SettingsSwitch
        testID="chat-draft-guesses"
        label={t("draftGuesses.setting")}
        hint={t("draftGuesses.hint")}
        value={settings.draftGuessesEnabled}
        onValueChange={(draftGuessesEnabled) => void updateSettings({ draftGuessesEnabled })}
      />
      {settings.draftGuessesEnabled ? (
        <SettingsSelect
          testID="chat-draft-guesses-delay"
          label={t("draftGuesses.delayLabel")}
          hint={t("draftGuesses.delayHint")}
          value={String(settings.draftGuessesDelayMs)}
          options={delayOptions}
          onValueChange={(value) =>
            void updateSettings({ draftGuessesDelayMs: Number(value) as DraftPauseDelayMs })
          }
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[2],
  },
  chip: {
    maxWidth: "100%",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface2,
  },
  continuationChip: {
    borderStyle: "dashed",
  },
  chipPressed: { opacity: 0.75 },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
