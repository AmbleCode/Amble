// Adapted from bb plugins/side-chat (MIT, Copyright (c) 2026 Michael Yong,
// https://github.com/get-bb/bb, commit feac1ee3f2bd688486932c96b30e91faefe5bd5f).
import { useTranslation } from "react-i18next";
import type { ToastApi } from "@/components/toast-host";
import {
  buildDraftWorkspaceAttachmentScopeKey,
  useWorkspaceAttachmentsStore,
} from "@/attachments/workspace-attachments-store";
import { chooseQuoteAndAskModel } from "@/features/documents/quote-and-ask/seed";
import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import { useFormPreferences } from "@/hooks/use-form-preferences";
import {
  buildChatHistoryAttachment,
  buildForkDraftSetup,
  type ForkAgentBoundary,
  type ForkAgentSource,
} from "@/hooks/use-fork-agent";
import { useStableEvent } from "@/hooks/use-stable-event";
import { generateDraftId } from "@/stores/draft-keys";
import { useSessionStore } from "@/stores/session-store";
import { toErrorMessage } from "@/utils/error-messages";
import type { WorkspaceDraftTabSetup } from "@/workspace-tabs/model";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { openWorkspaceTargetAtLocation } from "@/workspace-tabs/open-beside";
import { useSideChatDraftStore } from "./draft-store";
import { normalizeSideChatAnchorText, sideChatOpenKey } from "./model";

export interface OpenSideChatRequest {
  agentId: string;
  agent: ForkAgentSource;
  workspaceId?: string;
  boundary?: ForkAgentBoundary;
  anchorText?: string;
  isCurrent?: () => boolean;
}

export interface UseOpenSideChatInput {
  serverId: string;
  toast?: ToastApi | null;
  readOnly?: boolean;
}

const inFlightSideChatOpens = new Map<string, Promise<void>>();

function resolveSideChatDraftSetup(input: {
  serverId: string;
  workspaceId: string;
  agent: ForkAgentSource;
  preferences: ReturnType<typeof useFormPreferences>["preferences"];
}): WorkspaceDraftTabSetup | undefined {
  const baseSetup = buildForkDraftSetup(input.agent);
  if (baseSetup) return baseSetup;
  const session = useSessionStore.getState().sessions[input.serverId];
  if (!session || !input.agent.cwd) return undefined;
  const defaultProvider = input.preferences.provider;
  const chosen = chooseQuoteAndAskModel({
    workspaceId: input.workspaceId,
    agents: [...session.agents.values()].map((entry) => ({
      provider: entry.provider,
      model: entry.model,
      updatedAt: entry.lastActivityAt ?? entry.updatedAt,
      workspaceId: entry.workspaceId,
      archivedAt: entry.archivedAt,
      background: entry.background,
    })),
    defaults: {
      provider: defaultProvider,
      model: defaultProvider
        ? input.preferences.providerPreferences?.[defaultProvider]?.model
        : undefined,
    },
  });
  if (!chosen) return undefined;
  return {
    provider: chosen.provider,
    cwd: input.agent.cwd,
    modeId: null,
    model: chosen.model ?? null,
    thinkingOptionId: null,
    providerOptions: {},
  };
}

export function useOpenSideChat(
  input: UseOpenSideChatInput,
): (request: OpenSideChatRequest) => Promise<void> {
  const { serverId, toast, readOnly = false } = input;
  const { t } = useTranslation();
  const { preferences } = useFormPreferences();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const supportsAgentForkContext = useHostMayHaveFeature(serverId, "agentForkContext") && !readOnly;

  const runOpen = useStableEvent(async (request: OpenSideChatRequest) => {
    const { agentId, agent, workspaceId, boundary, isCurrent } = request;
    const anchorText = normalizeSideChatAnchorText(request.anchorText ?? "");
    try {
      if (!supportsAgentForkContext) {
        toast?.error(t("message.actions.forkUnavailable"));
        return;
      }
      const workspaceKey = workspaceId
        ? buildWorkspaceTabPersistenceKey({ serverId, workspaceId })
        : null;
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (!workspaceId || !workspaceKey) {
        throw new Error(t("message.actions.forkMissingWorkspace"));
      }

      const baseSetup = resolveSideChatDraftSetup({ serverId, workspaceId, agent, preferences });
      if (!baseSetup) {
        throw new Error(t("sideChat.openFailed"));
      }

      const draftId = generateDraftId();
      const payload = await client.buildAgentForkContext(agentId, boundary);
      if (isCurrent?.() === false) return;

      const attachment = buildChatHistoryAttachment({
        draftId,
        serverId,
        agentId,
        payload,
        missingAttachmentMessage: t("message.actions.forkFailed"),
      });
      useWorkspaceAttachmentsStore.getState().setWorkspaceAttachments({
        scopeKey: buildDraftWorkspaceAttachmentScopeKey(draftId),
        attachments: [attachment],
      });
      useSideChatDraftStore.getState().setSideChatDraft(draftId, {
        sourceAgentId: agentId,
        anchorText,
      });

      const setup: WorkspaceDraftTabSetup = {
        ...baseSetup,
        sideChat: { sourceAgentId: agentId },
      };
      openWorkspaceTargetAtLocation({
        workspaceKey,
        target: { kind: "draft", draftId, setup },
        location: "side",
      });
    } catch (error) {
      toast?.error(toErrorMessage(error) || t("sideChat.openFailed"));
    }
  });

  return useStableEvent((request: OpenSideChatRequest) => {
    const anchorText = normalizeSideChatAnchorText(request.anchorText ?? "");
    const key = sideChatOpenKey({
      sourceAgentId: request.agentId,
      boundary: request.boundary,
      anchorText,
    });
    const pending = inFlightSideChatOpens.get(key);
    if (pending !== undefined) {
      return pending;
    }
    const run = runOpen({ ...request, anchorText });
    inFlightSideChatOpens.set(key, run);
    void run.finally(() => {
      if (inFlightSideChatOpens.get(key) === run) {
        inFlightSideChatOpens.delete(key);
      }
    });
    return run;
  });
}

export function useSendToMainChat(input: {
  serverId: string;
  sourceAgentId: string | null;
  toast?: ToastApi | null;
}): ((text: string) => Promise<void>) | undefined {
  const { serverId, sourceAgentId, toast } = input;
  const { t } = useTranslation();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const supportsNonAgentQueue = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.nonAgentMessageQueue === true,
  );

  const send = useStableEvent(async (text: string) => {
    const trimmed = text.trim();
    if (!sourceAgentId || !trimmed) return;
    try {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      await client.sendAgentMessage(
        sourceAgentId,
        trimmed,
        supportsNonAgentQueue ? { activeTurnBehavior: "queue" } : {},
      );
      toast?.success(t("sideChat.sentToMain"));
    } catch (error) {
      toast?.error(toErrorMessage(error) || t("sideChat.sendToMainFailed"));
    }
  });

  return sourceAgentId ? send : undefined;
}
