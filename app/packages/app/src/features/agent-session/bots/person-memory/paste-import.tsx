import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import type { PersonFactsModel, PersonFactsState } from "./model";
import { MEMORY_PASTE_MAX_CHARS, MEMORY_PROMPT, readPastedMemories } from "./paste-import-model";

function Entry({
  text,
  chosen,
  disabled,
  onChange,
}: {
  text: string;
  chosen: boolean;
  disabled: boolean;
  onChange(text: string, chosen: boolean): void;
}) {
  const { t } = useTranslation();
  const change = useCallback((value: boolean) => onChange(text, value), [onChange, text]);
  return (
    <View style={styles.entry}>
      <Text style={styles.entryText}>{text}</Text>
      <Switch
        value={chosen}
        disabled={disabled}
        onValueChange={change}
        accessibilityLabel={t("botsPersonMemory.importUse", {
          defaultValue: "Add this entry: {{fact}}",
          fact: text.slice(0, 60),
        })}
      />
    </View>
  );
}

/**
 * Paste another assistant's answer, look through the entries, and add the chosen ones as shared
 * facts. Nothing is saved until Add; what does not fit under the fact limit starts switched off.
 */
export function PersonFactsImport({
  model,
  state,
  maxChars,
}: {
  model: PersonFactsModel;
  state: PersonFactsState;
  maxChars: number;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState("");
  /** Entries the person switched on or off; the rest follow the room left. */
  const [picked, setPicked] = useState<Readonly<Record<string, boolean>>>({});
  const [adding, setAdding] = useState(false);
  const entries = readPastedMemories(
    answer,
    state.facts.map((fact) => fact.text),
    maxChars,
  );
  const room = Math.max(0, state.limit - state.facts.length);
  const isChosen = (text: string, index: number) => picked[text] ?? index < room;
  const chosen = entries.filter(isChosen);
  const pick = useCallback(
    (text: string, value: boolean) => setPicked((current) => ({ ...current, [text]: value })),
    [],
  );
  const toggle = useCallback(() => {
    setOpen((value) => !value);
    setAnswer("");
    setPicked({});
  }, []);
  const copy = useCallback(() => void Clipboard.setStringAsync(MEMORY_PROMPT), []);
  const add = async () => {
    setAdding(true);
    // One at a time, stopping at the first refusal; saved entries leave the list by themselves.
    for (const text of chosen) {
      if (!(await model.save({ text, enabled: true }))) break;
    }
    setAdding(false);
  };
  const busy = adding || state.busy;
  if (!open)
    return (
      <View style={styles.row}>
        <Button size="sm" variant="outline" onPress={toggle} testID="person-facts-import">
          {t("botsPersonMemory.import", { defaultValue: "Import from another assistant" })}
        </Button>
      </View>
    );
  return (
    <View style={[settingsStyles.card, styles.panel]} testID="person-facts-import-panel">
      <Text style={styles.hint}>
        {t("botsPersonMemory.importHint", {
          defaultValue:
            "Copy the prompt into ChatGPT, Claude, Gemini or Grok, then paste its whole answer here.",
        })}
      </Text>
      <View style={styles.row}>
        <Button size="sm" onPress={copy} testID="person-facts-import-copy">
          {t("botsPersonMemory.copyPrompt", { defaultValue: "Copy prompt" })}
        </Button>
        <Button size="sm" variant="ghost" onPress={toggle} disabled={adding}>
          {t("botsPersonMemory.cancel", { defaultValue: "Cancel" })}
        </Button>
      </View>
      <Field label={t("botsPersonMemory.answer", { defaultValue: "Answer" })}>
        <FormTextInput
          accessibilityLabel={t("botsPersonMemory.answer", { defaultValue: "Answer" })}
          initialValue=""
          onChangeText={setAnswer}
          maxLength={MEMORY_PASTE_MAX_CHARS}
          multiline
          style={styles.input}
          testID="person-facts-import-answer"
        />
      </Field>
      {answer.trim() ? (
        <SettingsRow
          hint={
            entries.length
              ? t("botsPersonMemory.importFound", {
                  defaultValue: "New entries: {{count}}. Room for {{room}} more facts.",
                  count: entries.length,
                  room,
                })
              : t("botsPersonMemory.importNone", {
                  defaultValue: "No new entries. Each entry is a line starting with a dash.",
                })
          }
        />
      ) : null}
      {entries.map((text, index) => (
        <Entry
          key={text}
          text={text}
          chosen={isChosen(text, index)}
          disabled={busy}
          onChange={pick}
        />
      ))}
      {entries.length ? (
        <View style={styles.row}>
          <Button
            onPress={add}
            disabled={busy || !chosen.length || chosen.length > room}
            testID="person-facts-import-add"
          >
            {t("botsPersonMemory.importAdd", {
              defaultValue: "Add {{count}}",
              count: chosen.length,
            })}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { padding: theme.spacing[3], gap: theme.spacing[2] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  input: { minHeight: 96, textAlignVertical: "top" },
  entry: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[3] },
  entryText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
