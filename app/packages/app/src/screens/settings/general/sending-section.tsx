// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { useAppSettings, type SendShortcut, type SendBehavior } from "@/hooks/use-settings";
import { useHardwareKeyboardPresent, supportsConfigurableComposerSendKeys } from "@/keyboard";
import { getShortcutOs } from "@/utils/shortcut-platform";
import { isWeb } from "@/constants/platform";

const SEND_BEHAVIORS: readonly SendBehavior[] = ["interrupt", "steer", "queue"];

export function SendingSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const shortcutsAvailable = useHardwareKeyboardPresent() && supportsConfigurableComposerSendKeys;
  const modifier = getShortcutOs() === "mac" ? "⌘" : "Ctrl";
  const options = useMemo(
    () =>
      SEND_BEHAVIORS.map((value) => ({
        value,
        label: t(`settings.general.defaultSend.options.${value}`),
      })),
    [t],
  );
  const change = useCallback(
    (sendBehavior: SendBehavior) => void updateSettings({ sendBehavior }),
    [updateSettings],
  );
  const changeBangCommands = useCallback(
    (bangCommands: boolean) => void updateSettings({ bangCommands }),
    [updateSettings],
  );
  const changeShowContextUsage = useCallback(
    (showContextUsage: boolean) => void updateSettings({ showContextUsage }),
    [updateSettings],
  );
  const changePlainTextComposer = useCallback(
    (plainTextComposer: boolean) => void updateSettings({ plainTextComposer }),
    [updateSettings],
  );
  const shortcutOptions = useMemo(
    () =>
      (["enter", "mod-enter"] as const).map((value) => ({
        value,
        label: t(`settings.general.sendShortcut.options.${value}`, { modifier }),
      })),
    [t, modifier],
  );
  const changeSendShortcut = useCallback(
    (sendShortcut: SendShortcut) => void updateSettings({ sendShortcut }),
    [updateSettings],
  );
  return (
    <SettingsSection title={t("settings.general.sending")}>
      <SettingsCard>
        {shortcutsAvailable ? (
          <SettingsSelect
            label={t("settings.general.sendShortcut.label")}
            value={settings.sendShortcut}
            options={shortcutOptions}
            onValueChange={changeSendShortcut}
          />
        ) : null}
        <SettingsSelect
          label={t("settings.general.defaultSend.label")}
          hint={t(
            shortcutsAvailable && settings.sendShortcut === "mod-enter"
              ? `settings.general.defaultSend.commandEnterDescriptions.${settings.sendBehavior}`
              : `settings.general.defaultSend.descriptions.${settings.sendBehavior}`,
            { modifier },
          )}
          value={settings.sendBehavior}
          options={options}
          onValueChange={change}
        />
        <SettingsSwitch
          testID="settings-bang-commands"
          label={t("settings.general.bangCommands.label")}
          hint={t("settings.general.bangCommands.hint")}
          value={settings.bangCommands}
          onValueChange={changeBangCommands}
        />
        <SettingsSwitch
          testID="settings-show-context-usage"
          label={t("settings.general.contextUsage.label")}
          hint={t("settings.general.contextUsage.hint")}
          value={settings.showContextUsage}
          onValueChange={changeShowContextUsage}
        />
        {/* Native inputs already paste plain text, so there is nothing to switch there. */}
        {isWeb ? (
          <SettingsSwitch
            testID="settings-plain-text-composer"
            label={t("settings.general.plainTextComposer.label")}
            hint={t("settings.general.plainTextComposer.hint")}
            value={settings.plainTextComposer}
            onValueChange={changePlainTextComposer}
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
