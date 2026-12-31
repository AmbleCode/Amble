// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast-context";
import { getDesktopHost } from "@/desktop/host";
import { useBrowserStore } from "@/desktop/browser/store";
import { useBrowserAddressStore } from "@/desktop/browser/address/store";
import { BrowserProfilesPanel } from "@/features/browser-access/browser-profiles";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";

export function BrowserDataSection() {
  const { t } = useTranslation();
  const toast = useToast();
  const clearInFlightRef = useRef(false);
  const [isClearing, setIsClearing] = useState(false);

  const handleClear = useCallback(async () => {
    if (clearInFlightRef.current) {
      return;
    }

    clearInFlightRef.current = true;
    setIsClearing(true);
    try {
      const confirmed = await confirmDialog({
        title: t("settings.general.browserData.confirmTitle"),
        message: t("settings.general.browserData.confirmMessage"),
        confirmLabel: t("settings.general.browserData.clear"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      });
      if (!confirmed) {
        return;
      }

      const clearProfile = getDesktopHost()?.browser?.clearProfile;
      if (!clearProfile) {
        throw new Error("Electron browser profile bridge is unavailable");
      }

      const hostServerIds = getHostRuntimeStore()
        .getHosts()
        .map((host) => host.serverId);
      await clearProfile(Object.keys(useBrowserStore.getState().browsersById), hostServerIds);
      useBrowserAddressStore.getState().clearPages();
      toast.show(t("settings.general.browserData.success"), { variant: "success" });
    } catch {
      toast.error(t("settings.general.browserData.error"));
    } finally {
      clearInFlightRef.current = false;
      setIsClearing(false);
    }
  }, [t, toast]);
  const clearButtonLabel = isClearing
    ? t("settings.general.browserData.clearing")
    : t("settings.general.browserData.clearData");

  const clearAction = useMemo(
    () => (
      <Button
        variant="outline"
        accessibilityLabel={t("settings.general.browserData.clear")}
        loading={isClearing}
        disabled={isClearing}
        onPress={handleClear}
        testID="settings-browser-profile-clear-default"
      >
        {clearButtonLabel}
      </Button>
    ),
    [clearButtonLabel, handleClear, isClearing, t],
  );
  return (
    <View testID="settings-browser-profiles">
      <BrowserProfilesPanel
        bridge={getDesktopHost()?.browser?.profiles}
        scopeKey="settings:browser-profiles"
        info={t("settings.general.browserData.description")}
        defaultAction={clearAction}
      />
    </View>
  );
}
