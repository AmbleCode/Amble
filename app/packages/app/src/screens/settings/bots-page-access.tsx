import { BotsSettingsPage } from "@/features/agent-session/bots/settings-page/index";
import { useSettingsPermissions } from "./settings-access";
import { allowsSettingsAction } from "./settings-destinations";

/**
 * Settings > Bots opens for every grant, as the Bots screens its controls came from do. The
 * computer's own Bot settings show only to a viewer who administers it, and the host still
 * authorizes every request.
 */
export function HostBotsAdminPage({ serverId }: { serverId: string }) {
  const permissions = useSettingsPermissions(serverId);
  return (
    <BotsSettingsPage
      serverId={serverId}
      admin={allowsSettingsAction(permissions, "hostAdministration")}
    />
  );
}
