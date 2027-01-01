// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import type { AttachmentMetadata } from "@/attachments/types";
import { acquireUserMessageImage } from "@/attachments/daemon-uploaded-image";
import { persistAttachmentFromDataUrl } from "@/attachments/service";
import type { UserMessageItem } from "@/types/stream";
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
import { plainRewindError } from "./plain-rewind-error";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { hostSupportsFeature } from "@/runtime/host-features";

interface UseRewindAgentMutationInput {
  serverId?: string;
  agentId?: string;
  messageId?: string;
  client?: DaemonClient | null;
  images: UserMessageItem["images"];
  inlineImages?: UserMessageItem["inlineImages"];
  attachments: UserMessageItem["attachments"];
}

interface RewindAgentInput {
  mode: RewindMode;
  rewoundText: string;
  reviewToken?: string;
  providerRestore?: boolean;
}

function rewindKey(serverId?: string, agentId?: string) {
  return ["agent-rewind", serverId, agentId];
}

export function useIsRewinding(serverId?: string, agentId?: string) {
  return useIsMutating({ mutationKey: rewindKey(serverId, agentId), exact: true }) > 0;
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
    () => rewindKey(input.serverId, input.agentId),
    [input.serverId, input.agentId],
  );
  const isPending = useIsRewinding(input.serverId, input.agentId);
  const { mutateAsync } = useMutation({
    mutationKey,
    mutationFn: async ({
      mode,
      rewoundText,
      reviewToken,
      providerRestore,
    }: RewindAgentInput & { targetKey: string }) => {
      if (!input.client || !input.agentId || !input.messageId) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      const client = input.client;
      const restore = composerRestore && shouldRestoreComposerForRewindMode(mode);
      let images: PromiseSettledResult<AttachmentMetadata>[] = [];
      // Once the rewind removes the message, nothing refers to its pictures until they are back
      // in the draft, so the attachment clean-up would delete them.
      const releases: Array<() => void> = [];
      const release = () => releases.forEach((done) => done());
      const keep = (metadata: AttachmentMetadata) => {
        releases.push(retainAttachmentForGarbageCollection(metadata.id));
        return metadata;
      };
      if (restore) {
        const reads = (input.images ?? []).map((image) =>
          acquireUserMessageImage({ image, client, serverId: input.serverId }),
        );
        // After a reload the message carries only the host's copy of its pictures.
        if (reads.length === 0) {
          for (const image of input.inlineImages ?? []) {
            reads.push(
              persistAttachmentFromDataUrl({
                dataUrl: `data:${image.mimeType};base64,${image.data}`,
                mimeType: image.mimeType,
              }),
            );
          }
        }
        images = await Promise.allSettled(reads.map((read) => read.then(keep)));
      }
      const deliver = async (agentId: string, messageId: string) => {
        if (providerRestore) await client.rewindAgent(agentId, messageId, mode, undefined, true);
        else await client.rewindAgent(agentId, messageId, mode, reviewToken);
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
            ? useSessionStore.getState().sessions[input.serverId]?.agentTimelineCursor.get(agentId)
            : undefined;
          if (!input.serverId) throw new Error(t("common.errors.daemonClientUnavailable"));
          await getHostRuntimeStore().fetchAgentTimeline(input.serverId, agentId, {
            ...planTimelineTailFetch(),
            ...(cursor ? { cursor: { epoch: cursor.epoch, seq: cursor.endSeq } } : {}),
          });
        }
      };
      await deliver(input.agentId, input.messageId).catch((error: unknown) => {
        release();
        throw error;
      });
      if (!restore) return null;
      return { text: rewoundText, images, attachments: input.attachments, release };
    },
    onSuccess: (draft, variables) => {
      if (!draft) return;
      if (variables.targetKey !== currentTarget.current) {
        draft.release();
        return;
      }
      const images = draft.images.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      composerRestore?.completeRewind({ ...draft, images });
      draft.release();
      if (images.length < draft.images.length) toast.show(t("rewind.errors.missingImages"));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? plainRewindError(error.message) : t("rewind.errors.failed"),
      );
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
