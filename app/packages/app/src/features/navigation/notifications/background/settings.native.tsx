import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Platform } from "react-native";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import { useHosts } from "@/runtime/host-runtime";
import { useHostFeatureMap } from "@/runtime/host-features";
import {
  backgroundAlertsAvailable,
  refreshBackgroundAlertsState,
  setBackgroundAlerts,
  setLiveStatus,
  useBackgroundAlertsState,
} from "./state.native";

/** Background alerts on every Android; Live status only where Android has Live Updates. */
export function AndroidAlertSettings() {
  const { t } = useTranslation();
  // A computer on an older version never says when an alert is due.
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const supported = useHostFeatureMap(serverIds, "backgroundAlerts");
  const hasOldHost = serverIds.some((serverId) => supported.get(serverId) === false);
  const state = useBackgroundAlertsState();

  // Both the connection's "Turn off" button and Android's own settings change these elsewhere.
  useEffect(() => {
    refreshBackgroundAlertsState();
    const subscription = AppState.addEventListener("change", refreshBackgroundAlertsState);
    return () => subscription.remove();
  }, []);

  const changeBackgroundAlerts = useCallback((on: boolean) => {
    void setBackgroundAlerts(on).catch((error) =>
      console.warn("[BackgroundAlerts] Could not change the background connection", error),
    );
  }, []);

  const changeLiveStatus = useCallback((on: boolean) => {
    void setLiveStatus(on).catch((error) =>
      console.warn("[BackgroundAlerts] Could not change Live status", error),
    );
  }, []);

  if (Platform.OS !== "android" || !backgroundAlertsAvailable) return null;

  let liveHint = t("androidAlerts.live.hint");
  if (!state.liveStatusSupported) {
    liveHint = t("androidAlerts.live.unsupported");
  } else if (state.liveStatus && !state.liveStatusAllowed) {
    liveHint = t("androidAlerts.live.blocked");
  }

  return (
    <SettingsSection title={t("androidAlerts.title")} testID="notification-android">
      <SettingsCard>
        <SettingsSwitch
          label={t("androidAlerts.background.label")}
          hint={t(
            state.backgroundAlerts && hasOldHost
              ? "androidAlerts.background.oldHost"
              : "androidAlerts.background.hint",
          )}
          value={state.backgroundAlerts}
          onValueChange={changeBackgroundAlerts}
          testID="notification-background-alerts-switch"
        />
        <SettingsSwitch
          label={t("androidAlerts.live.label")}
          hint={liveHint}
          value={state.liveStatusSupported && state.liveStatus}
          onValueChange={changeLiveStatus}
          disabled={!state.liveStatusSupported}
          testID="notification-live-status-switch"
        />
      </SettingsCard>
    </SettingsSection>
  );
}
