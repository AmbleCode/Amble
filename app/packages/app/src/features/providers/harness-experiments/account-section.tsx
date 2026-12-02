import { useCallback } from "react";
import { SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

/**
 * Presentation only. Host-owned account switching and permissions are unchanged.
 * Rendered in Settings > Appearance.
 */
export function AccountHandoffSetting() {
  const { settings, updateSettings } = useAppSettings();
  const setShowMessages = useCallback(
    (showAccountHandoffMessages: boolean) => {
      void updateSettings({ showAccountHandoffMessages }).catch(() => undefined);
    },
    [updateSettings],
  );
  return (
    <SettingsSwitch
      testID="appearance-account-handoff-messages"
      label="Show account handoff messages"
      hint="Shows account switching and Fork notices in chats on this device. Errors always stay visible."
      value={settings.showAccountHandoffMessages}
      onValueChange={setShowMessages}
    />
  );
}
