import { View } from "react-native";
import { SettingsCard } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { talkBridge, TalkControlSetting } from "./talk-control";
import { useOwnerComputerUse } from "./use-owner-computer-use";

/** "Talk, it clicks" in the Voice settings. It still runs under computer use's own permissions. */
export function TalkControlHostSetting({ serverId }: { serverId: string }) {
  const { request, state } = useOwnerComputerUse(serverId);
  if (!request || !talkBridge()) return null;
  return (
    <View style={settingsStyles.section}>
      <SettingsCard>
        <TalkControlSetting
          key={serverId}
          serverId={serverId}
          enabled={state?.enabled === true}
          supported={state?.supported !== false}
        />
      </SettingsCard>
    </View>
  );
}
