import { useCallback } from "react";
import {
  SettingsAction,
  SettingsAddRow,
  SettingsCard,
  SettingsInput,
  SettingsSection,
} from "@/components/settings";
import { CARPLAY_MAX_SHORTCUTS } from "./model";
import { useCarPlayShortcuts, type CarPlayShortcut } from "./shortcuts";

function ShortcutRows({ shortcut }: { shortcut: CarPlayShortcut }) {
  const change = useCarPlayShortcuts((state) => state.change);
  const remove = useCarPlayShortcuts((state) => state.remove);
  const changeTitle = useCallback(
    (title: string) => change(shortcut.id, { title }),
    [change, shortcut.id],
  );
  const changePrompt = useCallback(
    (prompt: string) => change(shortcut.id, { prompt }),
    [change, shortcut.id],
  );
  const removeThis = useCallback(() => remove(shortcut.id), [remove, shortcut.id]);
  return (
    <SettingsCard testID="settings-carplay-shortcut">
      <SettingsInput
        label="Name"
        initialValue={shortcut.title}
        onChangeText={changeTitle}
        placeholder="Brief me"
      />
      <SettingsInput
        label="Prompt"
        initialValue={shortcut.prompt}
        onChangeText={changePrompt}
        placeholder="What needs me today?"
      />
      <SettingsAction label="Remove shortcut" actionLabel="Remove" onPress={removeThis} />
    </SettingsCard>
  );
}

/** Prompts the car offers on Chats; a tap calls the selected Bot and sends the prompt. */
export function CarPlayShortcutsSettings() {
  const shortcuts = useCarPlayShortcuts((state) => state.shortcuts);
  const add = useCarPlayShortcuts((state) => state.add);
  return (
    <SettingsSection title="CarPlay shortcuts" testID="settings-carplay-shortcuts">
      {shortcuts.map((shortcut) => (
        <ShortcutRows key={shortcut.id} shortcut={shortcut} />
      ))}
      {shortcuts.length < CARPLAY_MAX_SHORTCUTS ? (
        <SettingsCard>
          <SettingsAddRow label="Add shortcut" onPress={add} />
        </SettingsCard>
      ) : null}
    </SettingsSection>
  );
}
