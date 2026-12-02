import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { useArchiveAgent } from "@/hooks/use-archive-agent";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { confirmSharedChatClose } from "@/features/conversations/workspace-share/close/index";
import { createAgentArchiveRequest, type AgentArchiveTarget } from "./request";

export function useConfirmedAgentArchive() {
  const { t } = useTranslation();
  const toast = useToast();
  const { archiveAgent, isArchivingAgent } = useArchiveAgent();
  return useMemo(() => {
    const request = createAgentArchiveRequest({
      canArchive: (target) => {
        const session = useSessionStore.getState().sessions[target.serverId];
        const agent =
          session?.agents.get(target.agentId) ?? session?.agentDetails.get(target.agentId);
        return Boolean(session?.client && agent && !agent.archivedAt && !isArchivingAgent(target));
      },
      confirm: confirmDialog,
      confirmation: {
        title: t("agentList.archiveSheet.title"),
        message: t("agentList.archiveSheet.message"),
        confirmLabel: t("agentList.archiveSheet.archive"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      },
      archive: archiveAgent,
    });
    return async (target: AgentArchiveTarget, beforeArchive?: () => void) => {
      try {
        const shared = { serverId: target.serverId, agentIds: [target.agentId] };
        if (!(await confirmSharedChatClose({ ...shared, action: "archive" }))) return false;
        return await request(target, beforeArchive);
      } catch {
        toast.error(t("agentList.archiveSheet.failed"));
        return false;
      }
    };
  }, [archiveAgent, isArchivingAgent, t, toast]);
}
