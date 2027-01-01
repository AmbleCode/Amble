import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import Coins from "lucide-react-native/icons/coins";
import Cpu from "lucide-react-native/icons/cpu";
import History from "lucide-react-native/icons/rotate-ccw-clock";
import { withUnistyles } from "react-native-unistyles";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";

// The icon each one is drawn with where it appears, at the size and stroke of the rows above.
const iconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedCpu = withUnistyles(Cpu);
const ThemedCoins = withUnistyles(Coins);
const ThemedHistory = withUnistyles(History);
const computerIcon = <ThemedCpu size={ICON_SIZE.md} strokeWidth={1.75} uniProps={iconMapping} />;
const replyCostsIcon = (
  <ThemedCoins size={ICON_SIZE.md} strokeWidth={1.75} uniProps={iconMapping} />
);
const gitHistoryIcon = (
  <ThemedHistory size={ICON_SIZE.md} strokeWidth={1.75} uniProps={iconMapping} />
);

/** On/off for the computer row at the top of the sidebar footer, on this device. */
export function ComputerStatsSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (value: boolean) => void updateSettings({ sidebarComputerStats: value }),
    [updateSettings],
  );
  return (
    <SettingsSwitch
      leading={computerIcon}
      label={t("builtInTools.computer.title")}
      value={settings.sidebarComputerStats}
      onValueChange={change}
      testID="settings-sidebar-computer-stats"
    />
  );
}

/** On/off for the footer's row of today's reply costs, on this device. */
export function ReplyCostsSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (value: boolean) => void updateSettings({ sidebarReplyCosts: value }),
    [updateSettings],
  );
  return (
    <SettingsSwitch
      leading={replyCostsIcon}
      label={t("builtInTools.replyCosts.title")}
      value={settings.sidebarReplyCosts}
      onValueChange={change}
      testID="settings-sidebar-reply-costs"
    />
  );
}

/** Git history is a tab, not a sidebar row, so it has its own card. */
export function TabsSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (value: boolean) => void updateSettings({ gitHistory: value }),
    [updateSettings],
  );
  return (
    <SettingsSection title={t("builtInTools.section")} testID="settings-sidebar-built-in-tools">
      <SettingsCard>
        <SettingsSwitch
          leading={gitHistoryIcon}
          label={t("builtInTools.gitHistory.title")}
          value={settings.gitHistory}
          onValueChange={change}
          testID="settings-git-history"
        />
      </SettingsCard>
    </SettingsSection>
  );
}
