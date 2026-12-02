import { readFile, rm } from "node:fs/promises";
import { z } from "zod";
import {
  CHANNEL_AGENT_DIRECT_ONLY_PLATFORMS,
  type ChannelAgentConnectionConfig,
} from "@getpaseo/protocol/channel-agent";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import { senderListed } from "./identity.js";
import type { ChannelInboundMessage } from "./contracts.js";

/**
 * Chat `/restart` (ADR-0240). Portions Copyright (c) 2025 Nous Research (MIT).
 * The command drains and restarts the host, records who
 * asked, and tells that chat when the host is back.
 *
 * Not every authorised sender may restart (a stricter rule than a
 * general command policy). Only a sender named in `ownerUserIds`, in an approved chat, may. The text is
 * never read by an agent, and the restart goes through the host's own lifecycle intent, so the
 * orderly drain of `features/conversations/chat-drain` runs exactly as for a restart from the Amble app.
 */
export const RESTART_COMMAND = /^\/restart$/iu;
export const RESTART_ACK = "Restarting Amble. I will say when I am back.";
export const RESTART_BACK = "Amble restarted and is back online.";
export const RESTART_IN_PROGRESS = "Amble is already restarting.";
export const RESTART_NOT_OWNER = "Only the owner can restart Amble from chat.";
export const RESTART_LOOP =
  "Amble restarted several times in a row. Restart it from the Amble app.";
export const RESTART_UNAVAILABLE = "This computer cannot restart from chat.";
/** A requester marker older than this is dropped unanswered. */
export const REQUESTER_FRESHNESS_MS = 600_000;

export type RestartVerdict = "allowed" | "not_owner" | "off";

/** Whether this sender may restart the host from this chat. Metadata only: no text is read. */
export function restartVerdict(
  config: Pick<
    ChannelAgentConnectionConfig,
    "platform" | "ownerUserIds" | "allowedChannelIds" | "botUserIds"
  >,
  message: Pick<ChannelInboundMessage, "userId" | "channelId">,
): RestartVerdict {
  const owners = config.ownerUserIds ?? [];
  if (owners.length === 0) return "off";
  const chatListed =
    config.allowedChannelIds.includes(message.channelId) ||
    CHANNEL_AGENT_DIRECT_ONLY_PLATFORMS.includes(config.platform);
  const isOwner =
    senderListed(config.platform, owners, message.userId) &&
    !senderListed(config.platform, config.botUserIds ?? [], message.userId);
  return isOwner && chatListed ? "allowed" : "not_owner";
}

const RequesterSchema = z
  .object({
    at: z.number(),
    connectionId: z.string().min(1).max(160),
    channelId: z.string().min(1).max(512),
    threadId: z.string().min(1).max(512),
    userId: z.string().min(1).max(512),
    platform: z.string().min(1).max(64),
  })
  .strict();
export type RestartRequester = z.infer<typeof RequesterSchema>;

/** The chat that asked for the restart, kept in the host's private directory until answered. */
export function createRequesterStore(file: string, now: () => number) {
  return {
    write(requester: Omit<RestartRequester, "at">): boolean {
      try {
        writePrivateFileAtomicSync(file, `${JSON.stringify({ at: now(), ...requester })}\n`);
        return true;
      } catch {
        return false;
      }
    },
    /** The fresh requester, or undefined (an unreadable or expired marker is removed). */
    async read(): Promise<RestartRequester | undefined> {
      try {
        const parsed = RequesterSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
        if (parsed.success && now() - parsed.data.at <= REQUESTER_FRESHNESS_MS) return parsed.data;
      } catch {
        // A missing or unreadable marker is no marker.
      }
      await rm(file, { force: true });
      return undefined;
    },
    async clear(): Promise<void> {
      await rm(file, { force: true });
    },
  };
}

/**
 * Chat `/restart` takes the same lifecycle path as a restart from the app (ADR-0240): the host's
 * lifecycle intent, which stops the daemon in an orderly way so the chat drain runs. Terminals are kept.
 */
export function lifecycleRestartRequester(
  onLifecycleIntent:
    | ((intent: {
        type: "restart";
        clientId: string;
        requestId: string;
        reason: string;
        keepTerminals: boolean;
      }) => void)
    | undefined,
  newId: () => string,
  logger: { error(fields: object, message: string): void },
): (reason: string) => boolean {
  return (reason) => {
    if (!onLifecycleIntent) return false;
    try {
      onLifecycleIntent({
        type: "restart",
        clientId: "chat-owner",
        requestId: newId(),
        reason,
        keepTerminals: true,
      });
      return true;
    } catch (error) {
      logger.error({ err: error }, "Failed to request a restart from chat");
      return false;
    }
  };
}
