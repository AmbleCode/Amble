import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { openExternalUrl } from "@/utils/open-external-url";

/**
 * Windows blocks a phone from reaching this computer on a network it treats as public, and the
 * failure shows only on the phone. Say what helps where the local code is made.
 */
export function WindowsNetworkNotice() {
  const { t } = useTranslation();
  const openSettings = useCallback(() => void openExternalUrl("ms-settings:network"), []);
  if (getDesktopHost()?.platform !== "win32") return null;
  return (
    <Alert
      size="sm"
      variant="info"
      description={t("deviceList.connect.windowsNetwork")}
      testID="pair-device-windows-network"
    >
      <Button variant="outline" size="sm" onPress={openSettings}>
        {t("deviceList.connect.openNetworkSettings")}
      </Button>
    </Alert>
  );
}
