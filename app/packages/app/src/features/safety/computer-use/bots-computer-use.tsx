import { View } from "react-native";
import { SettingsCard } from "@/components/settings";
import { getElectronHost } from "@/desktop/electron/host";
import { settingsStyles } from "@/styles/settings";
import { OwnerComputerUseBots } from "./bot-list";
import { useOwnerComputerUse } from "./use-owner-computer-use";

/**
 * The per-Bot computer-use switches, shown in the Bots settings. Like the rest of computer use they
 * are read and written only over the local owner bridge.
 */
export function BotsComputerUseSetting({ serverId }: { serverId: string }) {
  const { request, state } = useOwnerComputerUse(serverId);
  const platform = getElectronHost()?.platform;
  if (!state?.supported || (platform !== "win32" && platform !== "windows")) return null;
  return (
    <View style={settingsStyles.section}>
      <SettingsCard>
        <OwnerComputerUseBots key={serverId} state={state} request={request} />
      </SettingsCard>
    </View>
  );
}
