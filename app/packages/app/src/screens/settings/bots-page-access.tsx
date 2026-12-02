import { BotsSettingsPage } from "@/features/agent-session/bots/settings-page/index";
import { SettingsAccess, useSettingsPermissions } from "./settings-access";
import { HOST_SETTINGS_ACTIONS } from "./settings-destinations";

/**
 * Settings > Bots behind its destination's grant. Hiding it from the list and search does not stop a
 * direct link, so a viewer who does not hold it never mounts the page. The host still authorizes
 * every request.
 */
export function HostBotsAdminPage({ serverId }: { serverId: string }) {
  const permissions = useSettingsPermissions(serverId);
  return (
    <SettingsAccess permissions={permissions} action={HOST_SETTINGS_ACTIONS.bots}>
      <BotsSettingsPage serverId={serverId} />
    </SettingsAccess>
  );
}
