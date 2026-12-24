import { Fragment, useCallback, useMemo, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import Circle from "lucide-react-native/icons/circle";
import { withUnistyles } from "react-native-unistyles";
import { MenuItem } from "@/components/ui/menu";
import { useToast } from "@/contexts/toast-context";
import {
  AgentNotificationMenuTrigger,
  useAgentNotificationMenuPages,
} from "@/features/navigation/notifications";
import { useHostFeature } from "@/runtime/host-features";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore, type Agent } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";

const ThemedCircle = withUnistyles(Circle);
const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const markUnreadIcon = <ThemedCircle size={16} uniProps={mutedMapping} />;

export interface WorkspaceAgentMenuController {
  readonly serverId: string;
  readonly agentId: string;
  readonly pages: ReturnType<typeof useAgentNotificationMenuPages>;
  readonly supportsMarkUnread: boolean;
  readonly canMarkUnread: boolean;
  readonly markUnread: () => void;
}

function agentCanBeMarkedUnread(agent: Agent | undefined): boolean {
  if (!agent || agent.archivedAt || agent.requiresAttention) return false;
  if (agent.pendingPermissions.length > 0) return false;
  if (agent.turn.phase === "open") return false;
  return agent.status === "idle" || agent.status === "error" || agent.status === "closed";
}

export function useWorkspaceAgentMenu(
  serverId: string | undefined,
  agentId: string | undefined,
): WorkspaceAgentMenuController | null {
  const { t } = useTranslation();
  const toast = useToast();
  const target = useMemo(
    () => (serverId && agentId ? { serverId, agentId } : null),
    [serverId, agentId],
  );
  const pages = useAgentNotificationMenuPages(target);
  const supportsMarkUnread = useHostFeature(serverId ?? null, "agentMarkUnread");
  const canMarkUnread = useSessionStore((state) => {
    if (!serverId || !agentId) return false;
    return agentCanBeMarkedUnread(state.sessions[serverId]?.agents.get(agentId));
  });
  const markUnread = useCallback(() => {
    if (!serverId || !agentId) return;
    const client = getHostRuntimeStore().getClient(serverId);
    if (!client) {
      toast.error(t("workspace.terminal.hostDisconnected"));
      return;
    }
    void client.markAgentUnread(agentId).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Failed to mark agent as unread");
    });
  }, [agentId, serverId, t, toast]);
  return useMemo(
    () => (target ? { ...target, pages, supportsMarkUnread, canMarkUnread, markUnread } : null),
    [canMarkUnread, markUnread, pages, supportsMarkUnread, target],
  );
}

/** The menu's own sub-pages beside the ones the other rows bring. */
export function withAgentMenuPages<Page>(
  pages: readonly Page[] | undefined,
  menu: WorkspaceAgentMenuController | null,
) {
  return [...(pages ?? []), ...(menu?.pages ?? [])];
}

/** An agent tab's rows follow Export chat. */
export function withAgentMenuItems(
  menu: WorkspaceAgentMenuController | null,
  entry: { key: string },
  row: ReactElement,
  testIDBase: string,
): ReactElement {
  if (!menu || entry.key !== "export-chat") return row;
  return (
    <Fragment key={entry.key}>
      {row}
      <WorkspaceAgentMenuItems menu={menu} testIDBase={testIDBase} />
    </Fragment>
  );
}

function WorkspaceAgentMenuItems({
  menu,
  testIDBase,
}: {
  menu: WorkspaceAgentMenuController;
  testIDBase: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      {menu.supportsMarkUnread ? (
        <MenuItem
          disabled={!menu.canMarkUnread}
          testID={`${testIDBase}-agent-mark-unread`}
          leading={markUnreadIcon}
          onSelect={menu.markUnread}
        >
          {t("sidebar.workspace.actions.markAsUnread")}
        </MenuItem>
      ) : null}
      <AgentNotificationMenuTrigger
        serverId={menu.serverId}
        agentId={menu.agentId}
        testID={`${testIDBase}-agent-notifications`}
      />
    </>
  );
}
