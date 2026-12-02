import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStoreWithEqualityFn } from "zustand/traditional";
import { shallow } from "zustand/shallow";
import { useToast } from "@/contexts/toast-context";
import { useArchiveAgent } from "@/hooks/use-archive-agent";
import { confirmSharedChatClose } from "@/features/conversations/workspace-share/close/index";
import { useSessionStore, type Agent } from "@/stores/session-store";
import {
  selectRunningProviderSubagentParentIds,
  useProviderSubagentStore,
} from "@/subagents/provider-state";
import {
  FINISHED_CHAT_IDLE_GRACE_MS,
  runCloseFinishedChats,
  selectFinishedWorkspaceChatIds,
  selectFinishedWorkspaceChats,
} from "./finished-agent-chats";

const EMPTY_AGENTS: ReadonlyMap<string, Agent> = new Map();

export interface CloseFinishedChatsController {
  finishedChatCount: number;
  isClosingFinishedChats: boolean;
  closeFinishedChats: () => void;
}

/**
 * Archives every finished root chat of one workspace. The count tracks the session store so the
 * menu item appears and disappears with the chats it can close; the click re-reads the store so
 * a chat that finished between render and press is included. Each archive rechecks both stores
 * so newly active children keep their parent open during a sequential cleanup.
 */
export function useCloseFinishedChats(input: {
  serverId: string;
  workspaceId: string;
}): CloseFinishedChatsController {
  const { serverId, workspaceId } = input;
  const { archiveAgent } = useArchiveAgent();
  const { t } = useTranslation();
  const toast = useToast();
  const [isClosing, setIsClosing] = useState(false);
  const [eligibilityRevision, refreshEligibility] = useReducer(
    (revision: number) => revision + 1,
    0,
  );
  const runningProviderParentAgentIds = useStoreWithEqualityFn(
    useProviderSubagentStore,
    (state) => selectRunningProviderSubagentParentIds(state.descriptors, serverId),
    shallow,
  );

  const { finishedChatCount, nextEligibilityAt } = useStoreWithEqualityFn(
    useSessionStore,
    (state) => {
      const selection = selectFinishedWorkspaceChats({
        agents: state.sessions[serverId]?.agents ?? EMPTY_AGENTS,
        workspaceId,
        runningProviderParentAgentIds,
      });
      return {
        finishedChatCount: selection.agentIds.length,
        nextEligibilityAt: selection.nextEligibilityAt,
      };
    },
    shallow,
  );

  useEffect(() => {
    if (nextEligibilityAt === null) return;
    const timer = setTimeout(
      refreshEligibility,
      Math.max(0, Math.min(nextEligibilityAt - Date.now(), FINISHED_CHAT_IDLE_GRACE_MS)),
    );
    return () => clearTimeout(timer);
  }, [eligibilityRevision, nextEligibilityAt, serverId, workspaceId]);

  const handleCloseFinishedChats = useCallback(() => {
    if (isClosing) {
      return;
    }
    const readFinishedChatIds = () =>
      selectFinishedWorkspaceChatIds({
        agents: useSessionStore.getState().sessions[serverId]?.agents ?? EMPTY_AGENTS,
        workspaceId,
        runningProviderParentAgentIds: selectRunningProviderSubagentParentIds(
          useProviderSubagentStore.getState().descriptors,
          serverId,
        ),
      });
    const agentIds = readFinishedChatIds();
    if (agentIds.length === 0) {
      return;
    }
    setIsClosing(true);
    void confirmSharedChatClose({ serverId, agentIds, action: "archive" })
      .then((confirmed) =>
        runCloseFinishedChats(
          confirmed ? agentIds : [],
          (agentId) => archiveAgent({ serverId, agentId }),
          (agentId) => readFinishedChatIds().includes(agentId),
        ),
      )
      .then((outcome) => {
        if (outcome.closedAgentIds.length === 0 && outcome.failures.length === 0) return;
        if (outcome.failures.length > 0) {
          toast.error(
            t("sidebar.workspace.toasts.closeFinishedChatsFailed", {
              count: outcome.failures.length,
            }),
          );
          return;
        }
        toast.show(
          t("sidebar.workspace.toasts.closeFinishedChatsDone", {
            count: outcome.closedAgentIds.length,
          }),
          { variant: "success" },
        );
        return;
      })
      .finally(() => setIsClosing(false));
  }, [archiveAgent, isClosing, serverId, t, toast, workspaceId]);

  return useMemo(
    () => ({
      finishedChatCount,
      isClosingFinishedChats: isClosing,
      closeFinishedChats: handleCloseFinishedChats,
    }),
    [finishedChatCount, handleCloseFinishedChats, isClosing],
  );
}
