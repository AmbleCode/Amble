import { useTranslation } from "react-i18next";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { PreviewIdleSettingsSection } from "./settings";

/** Preview inactivity times of the selected computer, for the computer's Performance settings page. */
export function HostPreviewIdleSettings({ serverId }: { serverId: string | null }) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  return (
    <PreviewIdleSettingsSection
      serverId={serverId}
      computerName={host ? hostDisplayName(host) : t("settings.groups.host")}
    />
  );
}
