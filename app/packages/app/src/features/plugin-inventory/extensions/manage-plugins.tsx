import React, { useCallback } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { isNative } from "@/constants/platform";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

/**
 * Installation and enablement stay in Settings > Plugins on the selected computer;
 * this only navigates there. Native clients have no Plugins page, so they get no button.
 */
export function ManagePluginsButton({ serverId, name }: { serverId?: string; name: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const open = useCallback(() => {
    if (serverId) router.push(buildSettingsHostSectionRoute(serverId, "plugins"));
  }, [router, serverId]);
  if (!serverId || isNative) return null;
  return (
    <Button
      variant="default"
      onPress={open}
      accessibilityLabel={t("Manage in Plugins: {{name}}", { name })}
    >
      {t("Manage in Plugins")}
    </Button>
  );
}
