// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";
import type { AgentSnapshotPayload, CreateAgentRequestMessage } from "@getpaseo/protocol/messages";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { prepareImageAttachmentsForSend } from "@/attachments/service";
import type { AttachmentMetadata } from "@/attachments/types";

export interface WorkspaceDraftAgentRequest {
  reasoningSummary?: "auto" | "none";
  hostId?: string;
  draftId?: string;
  workspaceId: string;
  config: AgentSessionConfig;
  text: string;
  clientMessageId: string;
  images?: AttachmentMetadata[];
  attachments?: CreateAgentRequestMessage["attachments"];
}

/**
 * Shared by the workspace draft tab and by the new-workspace screen when it finishes creation
 * after the user has already navigated away and no draft tab will ever mount.
 */
export async function requestWorkspaceDraftAgent(
  client: DaemonClient,
  request: WorkspaceDraftAgentRequest,
): Promise<AgentSnapshotPayload> {
  const imagePayload = await prepareImageAttachmentsForSend({ client, images: request.images });
  const mergedAttachments = [...(request.attachments ?? []), ...(imagePayload.attachments ?? [])];
  return await client.createAgent({
    ...(request.reasoningSummary !== undefined
      ? { reasoningSummary: request.reasoningSummary }
      : {}),
    config: request.config,
    workspaceId: request.workspaceId,
    clientMessageId: request.clientMessageId,
    // Both callers submit a user-authored draft. Preserve the host's explicit
    // confirmation requirement when the new workspace finishes in the background.
    confirmRemoteAgent: true,
    ...(request.text ? { initialPrompt: request.text } : {}),
    ...(imagePayload.images ? { images: imagePayload.images } : {}),
    ...(mergedAttachments.length > 0 ? { attachments: mergedAttachments } : {}),
  });
}
