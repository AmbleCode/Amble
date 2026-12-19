/**
 * Sends a tagged message through the host's ordinary person-to-agent message request, so the
 * host's own permission checks decide what the person can reach. A busy chat queues it.
 */
import type { ComposerAttachment } from "@/attachments/types";
import { prepareImageAttachmentsForSend } from "@/attachments/service";
import {
  resolveComposerAttachmentSubmitFormat,
  splitComposerAttachmentsForSubmit,
} from "@/composer/attachments/submit";
import type { AgentAttachment, UploadedFileAttachment } from "@getpaseo/protocol/messages";
import type { TagTarget } from "./tags";

export interface TagClient {
  fetchAgent(input: {
    agentId: string;
    timeout: number;
  }): Promise<{ agent: { archivedAt?: unknown; status?: string } } | null>;
  sendAgentMessage(
    agentId: string,
    text: string,
    options: {
      messageId: string;
      activeTurnBehavior: "queue";
      images?: Array<{ data: string; mimeType: string }>;
      attachments?: AgentAttachment[];
    },
  ): Promise<{ deliveryStatus?: "queued" }>;
  uploadFile?(input: {
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }): Promise<{ requestId: string; file: UploadedFileAttachment | null; error: string | null }>;
  getLastServerInfoMessage?(): {
    features?: { uploadedImageAttachments?: boolean; forgeSearch?: boolean };
  } | null;
}

export interface TagDelivery {
  target: TagTarget & { serverId: string; agentId: string };
  messageId: string;
  /** The chat was working, so the message waits for its current turn. */
  busy: boolean;
}

export interface TagFailure {
  target: TagTarget;
  reason: string;
}

/** A short line telling the recipient who this is from and where it was written. */
export function taggedMessage(body: string, chatTitle: string | null): string {
  const title = chatTitle?.replace(/\s+/g, " ").trim().slice(0, 80);
  const from = title ? `my chat "${title}"` : "another chat";
  const note = `(I tagged you from ${from}.)`;
  return body.trim() ? `${note}\n\n${body}` : note;
}

/** Converts the person's selected composer attachments into the host's ordinary message payload. */
export async function prepareTaggedAttachments(input: {
  attachments: readonly ComposerAttachment[];
  client: TagClient;
}): Promise<{
  images?: Array<{ data: string; mimeType: string }>;
  attachments: AgentAttachment[];
}> {
  if (input.attachments.length === 0) return { attachments: [] };
  const supportsForge = input.client.getLastServerInfoMessage?.()?.features?.forgeSearch === true;
  const split = splitComposerAttachmentsForSubmit([...input.attachments], {
    format: resolveComposerAttachmentSubmitFormat({ supportsForgeAttachments: supportsForge }),
  });
  if (split.images.length === 0) return { attachments: split.attachments };
  if (!input.client.uploadFile) throw new Error("This computer cannot receive images right now.");
  const uploadFile = input.client.uploadFile.bind(input.client);
  const prepared = await prepareImageAttachmentsForSend({
    client: {
      uploadFile,
      getLastServerInfoMessage: () => input.client.getLastServerInfoMessage?.() ?? null,
    },
    images: split.images,
  });
  return {
    ...(prepared.images ? { images: prepared.images } : {}),
    attachments: [...split.attachments, ...(prepared.attachments ?? [])],
  };
}

export async function deliverTags(input: {
  targets: readonly (TagTarget & { serverId: string; agentId: string })[];
  text: string;
  /** Attachments chosen in the person's composer; they stay on this computer's host. */
  attachments?: readonly ComposerAttachment[];
  sourceServerId?: string;
  getClient(serverId: string): TagClient | null | undefined;
  /** The same id for a retry of the same message, so the host never delivers it twice. */
  messageId(target: TagTarget): string;
}): Promise<{ sent: TagDelivery[]; failed: TagFailure[] }> {
  const sent: TagDelivery[] = [];
  const failed: TagFailure[] = [];
  for (const target of input.targets) {
    try {
      const client = input.getClient(target.serverId);
      if (!client) throw new Error("its computer is not connected");
      if (
        input.attachments?.length &&
        input.sourceServerId &&
        target.serverId !== input.sourceServerId
      )
        throw new Error("attachments stay on the sending computer");
      const current = await client.fetchAgent({ agentId: target.agentId, timeout: 10000 });
      if (!current || current.agent.archivedAt) throw new Error("its chat is archived or gone");
      const prepared = input.attachments?.length
        ? await prepareTaggedAttachments({ attachments: input.attachments, client })
        : null;
      const messageId = input.messageId(target);
      const receipt = await client.sendAgentMessage(target.agentId, input.text, {
        messageId,
        activeTurnBehavior: "queue",
        ...(prepared?.images ? { images: prepared.images } : {}),
        ...(prepared?.attachments.length ? { attachments: prepared.attachments } : {}),
      });
      sent.push({
        target,
        busy: current.agent.status === "running" && receipt.deliveryStatus === "queued",
        messageId,
      });
    } catch (error) {
      failed.push({ target, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { sent, failed };
}
