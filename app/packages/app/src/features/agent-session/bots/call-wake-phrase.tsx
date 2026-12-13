// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { SheetAwareTextInput } from "@/components/ui/text-input/sheet-aware";
import {
  readWakeSettings,
  removeWakePhrase,
  saveWakePhrase,
  type WakeSettings,
} from "@/features/voice/wake/wake-store";
import type { WakePhraseIssue } from "@/features/voice/wake/wake-phrases";

const ThemedPhraseInput = withUnistyles(SheetAwareTextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));

/**
 * The wake phrase bound to one Bot: a short phrase said while Amble is open that starts a
 * call with this Bot. Kept on this device; listening itself is turned on for the phone in
 * Settings > Voice and is off until then.
 */
export function CallWakePhrase({ botId, botName }: { botId: string; botName: string }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<WakeSettings | null>(null);
  const [draft, setDraft] = useState("");
  const [issue, setIssue] = useState<WakePhraseIssue | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const next = await readWakeSettings();
        if (!cancelled) setSettings(next);
      } catch {
        if (!cancelled) setSettings(null);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const saved = settings?.bindings.find((binding) => binding.botId === botId) ?? null;

  const save = useCallback(() => {
    setSaving(true);
    const run = async () => {
      try {
        const result = await saveWakePhrase({ botId, botName, phrase: draft });
        setIssue(result.issue);
        setSettings(result.settings);
        if (!result.issue) setDraft("");
      } catch {
        setIssue(null);
      } finally {
        setSaving(false);
      }
    };
    void run();
  }, [botId, botName, draft]);

  const remove = useCallback(() => {
    const run = async () => {
      try {
        setSettings(await removeWakePhrase(botId));
        setIssue(null);
      } catch {
        // Removing a phrase that is not saved is already the intended state.
      }
    };
    void run();
  }, [botId]);

  return (
    <View style={styles.wrap} testID="bot-wake-phrase">
      <Text style={styles.title}>{t("Wake phrase")}</Text>
      <Text style={styles.hint}>
        {settings?.enabled
          ? t("Say this to start a call while Amble is open. It listens only in the app.")
          : t("Listening is off. Turn on Wake phrases in Settings > Voice.")}
      </Text>
      {saved ? (
        <View style={styles.row}>
          <Text style={styles.saved} numberOfLines={1} testID="bot-wake-phrase-saved">
            “{saved.phrase}”
          </Text>
          <Button
            size="sm"
            variant="ghost"
            onPress={remove}
            accessibilityLabel={t("Remove phrase")}
          >
            {t("Remove")}
          </Button>
        </View>
      ) : (
        <View style={styles.row}>
          <ThemedPhraseInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t("hey {{name}}", { name: botName })}
            accessibilityLabel={t("Wake phrase")}
            onSubmitEditing={save}
            testID="bot-wake-phrase-input"
            style={styles.input}
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={saving || draft.trim().length === 0}
            onPress={save}
            accessibilityLabel={t("Save phrase")}
          >
            {t("Save")}
          </Button>
        </View>
      )}
      {issue ? (
        <Text style={styles.error} role="alert">
          {issue === "too_short"
            ? t("Use at least two words, so ordinary speech does not start a call.")
            : issue === "duplicate"
              ? t("That phrase already starts another Bot's call.")
              : t("Enter a wake phrase.")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrap: {
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  title: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  saved: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  input: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
