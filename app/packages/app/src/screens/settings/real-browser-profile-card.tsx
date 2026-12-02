import React, { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { getIsElectron } from "@/constants/platform";
import { useDesktopSettings } from "@/desktop/settings/desktop-settings";
import { settingsStyles } from "@/styles/settings";

/**
 * Settings > Browser profile. Device-local, off by default, desktop only. Turning it off also
 * stops the managed browser and deletes the copied sign-in data (handled in desktop main).
 */
export function RealBrowserProfileCard() {
  const { t } = useTranslation();
  const { settings, updateSettings, isLoading, isSaving } = useDesktopSettings();

  const handleValueChange = useCallback(
    (next: boolean) => {
      void updateSettings({ browser: { useRealProfile: next } });
    },
    [updateSettings],
  );

  if (!getIsElectron()) return null;

  return (
    <View style={settingsStyles.card} testID="settings-real-browser-profile-card">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>
            {t("settings.browserProfile.title", { defaultValue: "Use my real browser profile" })}
          </Text>
          <Text style={settingsStyles.rowHint}>
            {t("settings.browserProfile.description", {
              defaultValue:
                "Local browsing uses your real logins. Amble copies your default browser's profile (cookies, logins, preferences) into a managed snapshot and drives it with your installed browser. Your live profile is never opened directly, and the copy is refreshed from it on each run. Only Chromium browsers (Chrome, Edge, Brave, Brave Origin, Chromium) are supported; a non-Chromium default fails with a clear message. Turning this off deletes the copy. Off by default.",
            })}
          </Text>
        </View>
        <Switch
          value={settings.browser.useRealProfile}
          onValueChange={handleValueChange}
          disabled={isLoading || isSaving}
          accessibilityLabel={t("settings.browserProfile.title", {
            defaultValue: "Use my real browser profile",
          })}
          testID="settings-real-browser-profile-switch"
        />
      </View>
    </View>
  );
}
