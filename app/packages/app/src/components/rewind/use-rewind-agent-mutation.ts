// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { planTimelineTailFetch } from "@/timeline/timeline-sync-plan";
import { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/contexts/toast-context";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { RewindMode } from "./use-rewind-capabilities";
import { useRewindComposerRestore } from "./composer-restore";
import { useSessionStore } from "@/stores/session-store";
import { shouldRestoreComposerForRewindMode } from "./rewind-mode";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { hostSupportsFeature } from "@/runtime/host-features";

interface UseRewindAgentMutationInput {
  serverId?: string;
  agentId?: string;
  messageId?: string;
  client?: DaemonClient | null;
}

interface RewindAgentInput {
  mode: RewindMode;
  rewoundText: string;
  reviewToken?: string;
}

export function useRewindAgentMutation(input: UseRewindAgentMutationInput): {
  rewindAgent: (input: RewindAgentInput) => Promise<void>;
  isPending: boolean;
  previewRewind: (
    mode: "files" | "both",
  ) => Promise<import("@getpaseo/protocol/messages").AgentRewindPreview>;
} {
  // The conversation, not the prompt: a rewind removes its own target, and the Command Center
  // then follows an earlier prompt before the host has replied.
  const targetKey = JSON.stringify([input.serverId, input.agentId]);
  const currentTarget = useRef(targetKey);
  currentTarget.current = targetKey;
  const toast = useToast();
  const { t } = useTranslation();
  const composerRestore = useRewindComposerRestore();
  const queryClient = useQueryClient();
  const mutationKey = useMemo(
    () => ["agent-rewind", input.serverId, input.agentId],
    [input.serverId, input.agentId],
  );
  const isPending = useIsMutating({ mutationKey, exact: true }) > 0;
  const { mutateAsync } = useMutation({
    mutationKey,
    mutationFn: async ({ mode, reviewToken }: RewindAgentInput & { targetKey: string }) => {
      if (!input.client || !input.agentId || !input.messageId) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      await input.client.rewindAgent(input.agentId, input.messageId, mode, reviewToken);
      // COMPAT(timelineRewindOperations): added in v0.18.0, remove after 2027-05-25. A daemon with
      // the feature delivers the rewind on the live timeline; an older one replaced the timeline
      // and this client has to read it again.
      const appliesLive =
        input.serverId !== undefined &&
        hostSupportsFeature(
          useSessionStore.getState().sessions[input.serverId]?.serverInfo,
          "timelineRewindOperations",
        );
      if (mode !== "files" && !appliesLive) {
        const cursor = input.serverId
          ? useSessionStore
              .getState()
              .sessions[input.serverId]?.agentTimelineCursor.get(input.agentId)
          : undefined;
        if (!input.serverId) throw new Error(t("common.errors.daemonClientUnavailable"));
        await getHostRuntimeStore().fetchAgentTimeline(input.serverId, input.agentId, {
          ...planTimelineTailFetch(),
          ...(cursor ? { cursor: { epoch: cursor.epoch, seq: cursor.endSeq } } : {}),
        });
      }
    },
    onSuccess: (_data, variables) => {
      if (variables.targetKey !== currentTarget.current) return;
      if (!shouldRestoreComposerForRewindMode(variables.mode)) {
        return;
      }
      composerRestore?.completeRewind(variables.rewoundText);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : t("rewind.errors.failed"));
    },
  });

  const rewindAgent = useCallback(
    async (rewindInput: RewindAgentInput) => {
      if (queryClient.isMutating({ mutationKey, exact: true }) > 0) {
        return;
      }
      await mutateAsync({ ...rewindInput, targetKey });
    },
    [mutateAsync, mutationKey, queryClient, targetKey],
  );

  return {
    rewindAgent,
    previewRewind: async (mode) => {
      if (!input.client || !input.agentId || !input.messageId)
        throw new Error("REWIND_PREVIEW_UNAVAILABLE");
      return input.client.previewRewindAgent(input.agentId, input.messageId, mode);
    },
    isPending,
  };
}
