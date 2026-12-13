import type { PluginClientContext } from "@lyre/plugin/client";
import { settingsScreen } from "./client/settings-screen";
import { shareWithComputer } from "./client/share";

const instance = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export default function contribute(client: PluginClientContext) {
  const deviceData = client.deviceData;
  const removeScreen = client.addSettingsScreen({
    id: "phone-data",
    title: "Phone data",
    icon: "Smartphone",
    Component: settingsScreen(deviceData),
  });
  const stopSharing = deviceData ? shareWithComputer(client, deviceData, instance) : undefined;
  return async () => {
    stopSharing?.();
    await removeScreen();
  };
}
