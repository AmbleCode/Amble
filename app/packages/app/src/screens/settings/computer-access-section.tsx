import { useRef } from "react";
import { View } from "react-native";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import {
  CROSS_COMPUTER_CAPABILITIES,
  usePermissionReveal,
} from "@/features/safety/permissions-settings";
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import { WorkOnThisComputerSettingsSection } from "@/features/work-on-this-computer";
import { useHosts } from "@/runtime/host-runtime";

/**
 * What other computers may do with this one, on the Devices page. Each owner keeps its own gate,
 * saving and authorization; the caller shows this only to a viewer who administers the computer.
 */
export function ComputerAccessSection({ serverId }: { serverId: string }) {
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  const visible = usePanelVisible();
  const scope = useRef<View>(null);
  usePermissionReveal(serverId, visible, scope);
  return (
    <View key={serverId} ref={scope} testID="computer-access-settings">
      <WorkOnThisComputerSettingsSection serverId={serverId} />
      <HostRemoteAccessPolicy
        serverId={serverId}
        hostLabel={host?.label ?? "This computer"}
        capabilities={CROSS_COMPUTER_CAPABILITIES}
      />
    </View>
  );
}
