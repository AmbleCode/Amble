import { useCallback, useRef, useEffect, useState } from "react";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";
import { useDraftStore } from "@/stores/draft-store";
import { useToast } from "@/contexts/toast-context";
import { useIsCompactFormFactor } from "@/constants/layout";

// The legacy repair request, scoped to the current workspace and existing agent permissions.
export const APP_DIAGNOSIS_PROMPT =
  "Diagnose and fix every currently observable issue in this app. Inspect the configured start commands, frontend and backend service logs, preview response, browser runtime errors, source diagnostics, and recent file changes. Identify root causes and prioritize anything preventing startup or rendering. Make the smallest safe edits inside the approved workspace, preserving existing behavior. Re-run relevant checks and reload the preview to verify the result. Report useful commands and outputs, and finish with any remaining blockers. Do not claim success without verification.";

export function useAppDiagnosis({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const client = useHostRuntimeClient(serverId);
  const key = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  const compact = useIsCompactFormFactor();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setPending(false);
    return () => {
      // This counter invalidates requests; it is not a captured DOM node.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
    };
  }, [key, client]);
  // Puts the request in a new chat's message box; the user picks a model and sends it.
  const openDraft = useCallback(
    (prompt: string) => {
      if (!key) return;
      const store = useWorkspaceLayoutStore.getState();
      const draftId = generateDraftId();
      useDraftStore.getState().saveDraftInput({
        draftKey: buildDraftStoreKey({ serverId, agentId: "", draftId }),
        draft: { text: prompt, attachments: [] },
      });
      const paneId = compact ? null : store.ensureSidePane(key);
      store.openTab({
        workspaceKey: key,
        target: { kind: "draft", draftId },
        intent: "new",
        ...(paneId ? { placement: { mode: "pane", paneId } as const } : {}),
      });
      toast.show("Choose a model and send the app diagnosis request.");
    },
    [key, compact, serverId, toast],
  );
  const send = useCallback(
    async (text: string) => {
      if (!key || !client || pending) return;
      const prompt = text.trim();
      if (!prompt) return;
      const store = useWorkspaceLayoutStore.getState();
      const layout = store.layoutByWorkspace[key];
      const agents = layout
        ? collectAllTabs(layout.root).filter((tab) => tab.target.kind === "agent")
        : [];
      // A single existing agent can receive the request directly. Never guess between agents
      // or overwrite an unsent composer draft. New sessions use the normal model picker/send flow.
      if (agents.length === 1 && agents[0]?.target.kind === "agent") {
        const agent = agents[0];
        const agentId = agents[0].target.agentId;
        const request = generation.current;
        setPending(true);
        try {
          await client.sendAgentMessage(agentId, prompt, {
            confirmRemoteAgent: true,
          });
          if (request === generation.current) store.focusTab(key, agent.tabId);
        } catch {
          if (request === generation.current)
            toast.error("AGENT_REQUEST_FAILED - Unable to ask the agent. Reconnect and retry.");
        } finally {
          if (request === generation.current) setPending(false);
        }
        return;
      }
      openDraft(prompt);
    },
    [key, client, pending, openDraft, toast],
  );
  // The toolbar button never sends: the request waits in a message box for review.
  const askAgent = useCallback(() => {
    if (!key || !client || pending) return;
    const store = useWorkspaceLayoutStore.getState();
    const layout = store.layoutByWorkspace[key];
    const agents = layout
      ? collectAllTabs(layout.root).filter((tab) => tab.target.kind === "agent")
      : [];
    if (agents.length === 1 && agents[0]?.target.kind === "agent") {
      const draftKey = buildDraftStoreKey({ serverId, agentId: agents[0].target.agentId });
      const drafts = useDraftStore.getState();
      drafts.flushDraftText(draftKey);
      const unsent = useDraftStore.getState().getDraftInput(draftKey);
      // Never overwrite something already typed or attached.
      if (!unsent?.text.trim() && !unsent?.attachments?.length) {
        drafts.replaceDraftText({ draftKey, text: APP_DIAGNOSIS_PROMPT });
        store.focusTab(key, agents[0].tabId);
        toast.show("Review the app diagnosis request, then send it.");
        return;
      }
    }
    openDraft(APP_DIAGNOSIS_PROMPT);
  }, [key, client, pending, serverId, openDraft, toast]);
  return { askAgent, send, pending };
}
