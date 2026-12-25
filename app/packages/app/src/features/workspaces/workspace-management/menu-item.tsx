import { useRouter } from "expo-router";
import Hammer from "lucide-react-native/icons/hammer";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useSessionStore } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";
import { availableWorkspaceTools } from "./availability";
import { WORKSPACE_TOOLS_SHOWN } from "./shown";

const ThemedHammer = withUnistyles(Hammer);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const WORKSPACE_TOOLS_ICON = <ThemedHammer size={16} uniProps={mutedColorMapping} />;

export function WorkspaceToolsMenuItem({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const session = useSessionStore((state) => state.sessions[serverId]);
  const openTools = useCallback(
    () =>
      router.push({
        pathname: "/h/[serverId]/workspace-tools",
        params: { serverId, workspaceId },
      }),
    [router, serverId, workspaceId],
  );
  if (
    !WORKSPACE_TOOLS_SHOWN ||
    !session?.workspaces.has(workspaceId) ||
    !availableWorkspaceTools(session.serverInfo?.features).length
  )
    return null;
  return (
    <DropdownMenuItem
      testID="workspace-header-workspace-tools"
      leading={WORKSPACE_TOOLS_ICON}
      onSelect={openTools}
    >
      {t("workspaceChrome.chrome.workspaceTools")}
    </DropdownMenuItem>
  );
}
