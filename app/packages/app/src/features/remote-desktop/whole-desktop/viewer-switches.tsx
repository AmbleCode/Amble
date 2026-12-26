import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { useAppSettings } from "@/hooks/use-settings";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { useAppRowApps } from "./app-row";

type SwitchName = "appRow" | "oneSurface" | "acceleration";

function SwitchRow({
  name,
  value,
  onChange,
}: {
  name: SwitchName;
  value: boolean | null;
  onChange(value: boolean): void;
}) {
  const { t } = useTranslation();
  const fallback = remoteDesktopViewerResources.en.settings[name];
  const label = String(
    t(`remoteDesktopViewer.settings.${name}.label`, { defaultValue: fallback.label }),
  );
  const hint = String(
    t(`remoteDesktopViewer.settings.${name}.hint`, { defaultValue: fallback.hint }),
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{label}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        testID={`remote-desktop-${name}-toggle`}
      />
    </View>
  );
}

/**
 * Device-local choices for the phone viewer. Each is kept on this device only and changes nothing
 * on the computer. The app row follows the Quick Access apps until the person decides.
 */
export function DesktopViewerSwitches({ serverId }: { serverId: string }) {
  const { settings, isLoading, updateSettings } = useAppSettings();
  const connected = useHostRuntimeIsConnected(serverId);
  const row = useAppRowApps(serverId, connected);
  // The settings store logs a failed save and the switch keeps showing the value in use.
  const setAppRow = useCallback(
    (remoteDesktopAppRow: boolean) =>
      void updateSettings({ remoteDesktopAppRow }).catch(() => undefined),
    [updateSettings],
  );
  const setOneSurface = useCallback(
    (remoteDesktopOneSurfaceKeyboard: boolean) =>
      void updateSettings({ remoteDesktopOneSurfaceKeyboard }).catch(() => undefined),
    [updateSettings],
  );
  const setAcceleration = useCallback(
    (remoteDesktopPointerAcceleration: boolean) =>
      void updateSettings({ remoteDesktopPointerAcceleration }).catch(() => undefined),
    [updateSettings],
  );
  return (
    <>
      <SwitchRow name="appRow" value={isLoading ? null : row.switchOn} onChange={setAppRow} />
      <SwitchRow
        name="oneSurface"
        value={isLoading ? null : settings.remoteDesktopOneSurfaceKeyboard}
        onChange={setOneSurface}
      />
      <SwitchRow
        name="acceleration"
        value={isLoading ? null : settings.remoteDesktopPointerAcceleration}
        onChange={setAcceleration}
      />
    </>
  );
}
