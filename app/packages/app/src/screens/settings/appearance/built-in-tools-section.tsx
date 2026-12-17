import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

/** On/off for the sidebar's computer and cost rows and the Git history tab, on this device. */
export function BuiltInToolsSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const setComputer = useCallback(
    (value: boolean) => void updateSettings({ sidebarComputerStats: value }),
    [updateSettings],
  );
  const setReplyCosts = useCallback(
    (value: boolean) => void updateSettings({ sidebarReplyCosts: value }),
    [updateSettings],
  );
  const setGitHistory = useCallback(
    (value: boolean) => void updateSettings({ gitHistory: value }),
    [updateSettings],
  );
  const setBotCostHistory = useCallback(
    (value: boolean) => void updateSettings({ botCostHistory: value }),
    [updateSettings],
  );
  return (
    <SettingsSection title={t("builtInTools.section")} testID="settings-appearance-built-in-tools">
      <SettingsCard>
        <SettingsSwitch
          label={t("builtInTools.computer.title")}
          value={settings.sidebarComputerStats}
          onValueChange={setComputer}
          testID="settings-sidebar-computer-stats"
        />
        <SettingsSwitch
          label={t("builtInTools.replyCosts.title")}
          value={settings.sidebarReplyCosts}
          onValueChange={setReplyCosts}
          testID="settings-sidebar-reply-costs"
        />
        <SettingsSwitch
          label={t("builtInTools.gitHistory.title")}
          value={settings.gitHistory}
          onValueChange={setGitHistory}
          testID="settings-git-history"
        />
        <SettingsSwitch
          label={t("botCostHistory.settingTitle")}
          hint={t("botCostHistory.settingHint")}
          value={settings.botCostHistory}
          onValueChange={setBotCostHistory}
          testID="settings-bot-cost-history"
        />
      </SettingsCard>
    </SettingsSection>
  );
}
