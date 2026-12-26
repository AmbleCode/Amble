import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import Unplug from "lucide-react-native/icons/unplug";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { SettingsRowMark } from "@/components/settings/service-row";
import type { Theme } from "@/styles/theme";

const ThemedUnplug = withUnistyles(Unplug);
const unplugProps = (theme: Theme) => ({ size: theme.iconSize.md, color: theme.colors.foreground });
const unplugMark = (
  <SettingsRowMark>
    <ThemedUnplug uniProps={unplugProps} />
  </SettingsRowMark>
);

/** Why nothing about bot access can be changed right now. */
export function ChatAppsOfflineNotice() {
  const { t } = useTranslation();
  return (
    <SettingsCard>
      <SettingsRow
        leading={unplugMark}
        label={t("chatApps.computerDisconnected")}
        hint={t("chatApps.computerDisconnectedHint")}
      />
    </SettingsCard>
  );
}
