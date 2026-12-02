// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { View } from "react-native";
import { AgentSoftwareSection } from "@/screens/settings/providers-section";

export function ProvidersStep({ serverId }: { serverId: string }) {
  return (
    <View>
      <AgentSoftwareSection serverId={serverId} />
    </View>
  );
}
