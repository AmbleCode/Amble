import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { TestNotificationState } from "@/desktop/permissions/use-desktop-permissions";
import { useDesktopSettings } from "@/desktop/settings/desktop-settings";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { settingsStyles } from "@/styles/settings";

export interface DesktopNotificationControlsProps {
  /** Notification permission is granted. The OS grant itself is primed in Permissions. */
  permissionsGranted: boolean;
  isPermissionBusy: boolean;
  testNotificationState: TestNotificationState;
  onSendTestNotification: () => void;
}

/**
 * Desktop sound and test rows for the Notifications section. The OS
 * notification permission row lives in Permissions, which owns every system
 * grant; this component owns only notification behavior and its result
 * messages.
 */
export function DesktopNotificationControls({
  permissionsGranted,
  isPermissionBusy,
  testNotificationState,
  onSendTestNotification,
}: DesktopNotificationControlsProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { settings, isSaving, updateSettings } = useDesktopSettings();

  const openPermissions = useCallback(() => {
    router.push(buildSettingsSectionRoute("notifications"));
  }, [router]);

  const handlePlaySoundChange = useCallback(
    (playSound: boolean) => {
      void updateSettings({ notifications: { playSound } }).catch(() => {
        // useDesktopSettings owns the user-visible IPC error.
      });
    },
    [updateSettings],
  );

  const isSendingTestNotification = testNotificationState.status === "sending";

  return (
    <>
      <View style={settingsStyles.card}>
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("settings.notifications.playSound")}</Text>
            <Text style={settingsStyles.rowHint}>{t("settings.notifications.playSoundHint")}</Text>
          </View>
          <Switch
            value={settings.notifications.playSound}
            onValueChange={handlePlaySoundChange}
            disabled={isSaving}
            accessibilityLabel={t("settings.notifications.playSound")}
            testID="desktop-notifications-play-sound-switch"
          />
        </View>
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("settings.notifications.test")}</Text>
            <Text style={settingsStyles.rowHint}>
              {permissionsGranted
                ? t("settings.notifications.testHint")
                : t("settings.notifications.permissionRequired")}
            </Text>
          </View>
          <View style={styles.testControls}>
            <Button
              variant="outline"
              size="sm"
              shape="round"
              onPress={onSendTestNotification}
              disabled={!permissionsGranted || isPermissionBusy || isSendingTestNotification}
            >
              {isSendingTestNotification
                ? t("settings.notifications.sending")
                : t("settings.notifications.send")}
            </Button>
            {!permissionsGranted ? (
              <Button
                variant="ghost"
                size="sm"
                shape="round"
                onPress={openPermissions}
                testID="desktop-notifications-permissions-link"
              >
                {t("settings.notifications.permissionsLink")}
              </Button>
            ) : null}
          </View>
        </View>
      </View>
      {testNotificationState.status === "success" ? (
        <Alert
          variant="success"
          title={t("settings.notifications.sentTitle")}
          description={t("settings.notifications.sentDescription")}
          testID="desktop-notifications-test-success"
        />
      ) : null}
      {testNotificationState.status === "error" ? (
        <Alert
          variant="error"
          title={t("settings.notifications.sendFailedTitle")}
          description={testNotificationState.message}
          testID="desktop-notifications-test-error"
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  testControls: { alignItems: "flex-end", gap: theme.spacing[2] },
}));
