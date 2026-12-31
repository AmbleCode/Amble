// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentAddress } from "@getpaseo/protocol/addresses";
import { useCallback } from "react";
import { useToast } from "@/contexts/toast-context";
import { i18n } from "@/i18n/i18next";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { toErrorMessage } from "@/utils/error-messages";
import { requestDetachSubagent, type ResolveDetachSubagentDialogInput } from "./detach-subagent";
import { useSubagentOpener } from "./opener";
import { navigateToAgent } from "@/utils/navigate-to-agent";

export { resolveDetachSubagentDialog, requestDetachSubagent } from "./detach-subagent";
export type {
  DetachSubagentDeps,
  RequestDetachSubagentInput,
  ResolveDetachSubagentDialogInput,
} from "./detach-subagent";

export function useDetachSubagent(): (address: AgentAddress) => void {
  const toast = useToast();
  const opener = useSubagentOpener();

  return useCallback(
    ({ serverId, agentId: subagentId }: AgentAddress) => {
      void requestDetachSubagent(
        { serverId, subagentId },
        {
          getSubagent: (id): ResolveDetachSubagentDialogInput | undefined =>
            useSessionStore.getState().sessions[serverId]?.agents?.get(id),
          confirm: confirmDialog,
          detachAgent: async ({ serverId: targetServerId, agentId }) => {
            const client = useSessionStore.getState().sessions[targetServerId]?.client;
            if (!client) {
              throw new Error(i18n.t("workspaceSetup.errors.hostDisconnected"));
            }
            await client.detachAgent(agentId);
          },
          openDetachedAgent: ({ serverId: targetServerId, agentId }) => {
            // Detached, it is no longer a subagent; a surface showing it in place keeps it there.
            if (opener?.({ kind: "agent", serverId: targetServerId, agentId, listed: true }))
              return;
            navigateToAgent({ serverId: targetServerId, agentId });
          },
          reportError: (error) => {
            toast.error(toErrorMessage(error));
          },
        },
      );
    },
    [opener, toast],
  );
}
