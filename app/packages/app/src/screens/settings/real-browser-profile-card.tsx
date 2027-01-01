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
                "New tabs that agents on this computer open with Amble's browser tools use your logins. Bots, agents on other computers, other browser tools and your own tabs don't. Amble copies your default browser's profile (cookies, saved logins, autofill, preferences) and runs your installed browser on the copy; it only reads your own profile. The copy is refreshed when that browser starts, or the last one is reused while a Windows browser is open. Chrome, Edge, Brave, Brave Origin and Chromium only. Current Chrome and Edge on Windows don't let a copy read their cookies, so tabs fail with a message. Turning this off deletes the copy. Off by default.",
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
