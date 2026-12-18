import { useCallback, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import { appLock } from "./app-lock";

export function AppLockSetting() {
  const { t } = useTranslation();
  const state = useSyncExternalStore(appLock.subscribe, appLock.getState);
  const [error, setError] = useState<string>();

  const change = useCallback(
    (enabled: boolean) => {
      setError(undefined);
      const reason = t(enabled ? "phone.lock.enableReason" : "phone.lock.disableReason");
      appLock.setEnabled(enabled, reason).then(
        (result) => {
          if (result === "unavailable") setError(t("phone.lock.unavailable"));
          return undefined;
        },
        () => setError(t("common.errors.unableToSave")),
      );
    },
    [t],
  );

  return (
    <SettingsSwitch
      label={t("phone.lock.title")}
      hint={t("phone.lock.description")}
      value={state.enabled}
      onValueChange={change}
      disabled={!state.loaded || state.authenticating}
      error={error}
      testID="settings-app-lock"
    />
  );
}
