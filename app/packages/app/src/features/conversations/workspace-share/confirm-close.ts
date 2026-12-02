import { i18n } from "@/i18n/i18next";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { createSharedChatCloseGuard } from "./close-guard";
import { rememberedShares } from "./remembered";

export const confirmSharedChatClose = createSharedChatCloseGuard({
  client(serverId) {
    const session = useSessionStore.getState().sessions[serverId];
    const client = session?.client;
    if (!client || session?.serverInfo?.features?.workspaceShare !== true) return null;
    return client;
  },
  confirm: ({ message, count }) =>
    confirmDialog({
      title: i18n.t("sharedChat.closeTitle"),
      message: i18n.t(`sharedChat.${message}`, { count }),
      confirmLabel: i18n.t("sharedChat.confirmEnd"),
      cancelLabel: i18n.t("sharedChat.cancel"),
      destructive: true,
    }),
  reportFailure() {
    void confirmDialog({
      title: i18n.t("sharedChat.closeTitle"),
      message: i18n.t("sharedChat.closeFailed"),
      confirmLabel: i18n.t("sharedChat.done"),
      cancelLabel: i18n.t("sharedChat.cancel"),
    });
  },
  remembered: rememberedShares,
});

/** Removing a project closes its workspaces, which ends the sharing of their chats. */
export async function confirmSharedProjectRemoval(
  hosts: readonly { serverId: string; projectId: string }[],
): Promise<boolean> {
  for (const { serverId, projectId } of hosts) {
    const workspaces = useSessionStore.getState().sessions[serverId]?.workspaces.values() ?? [];
    const workspaceIds = [...workspaces]
      .filter((workspace) => workspace.projectId === projectId)
      .map((workspace) => workspace.id);
    if (!(await confirmSharedChatClose({ serverId, workspaceIds, action: "workspace" })))
      return false;
  }
  return true;
}
