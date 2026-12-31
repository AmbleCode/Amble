import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { AgentMessageQueueStore } from "../../../server/agent/agent-messages/store.js";
import type { AgentAttachment } from "../../../server/messages.js";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import type { QueuedMessageDetails, QueuedMessageDetailsStore } from "../host-queue/details.js";

const FileSchema = z.array(
  z.object({
    agentId: z.string(),
    messageId: z.string(),
    text: z.string(),
    attachments: z.array(z.custom<AgentAttachment>()),
    fingerprint: z.string().optional(),
    details: z.custom<QueuedMessageDetails>(),
  }),
);

export type PreLoadMessage = z.infer<typeof FileSchema>[number];

/**
 * A person's message to a chat that is not loaded is on disk while the chat's history loads, which
 * can take long. The send itself is unchanged and drops the copy once the load ends, so only a
 * daemon that stopped during the load leaves one. The next start puts it in the chat's queue, held,
 * for the person to send. Adapted from getpaseo/paseo #15388 (Apache-2.0).
 */
export function createPreLoadSaves(filePath: string, onError: (error: unknown) => void) {
  let loading: Promise<Map<string, PreLoadMessage>> | null = null;
  let saving: Promise<void> = Promise.resolve();
  const keyOf = (agentId: string, messageId: string) => `${agentId}\n${messageId}`;

  function read() {
    loading ??= readFile(filePath, "utf8")
      .then((text) => FileSchema.parse(JSON.parse(text)))
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") onError(error);
        return [];
      })
      .then((rows) => new Map(rows.map((row) => [keyOf(row.agentId, row.messageId), row])));
    return loading;
  }

  async function write(change: (rows: Map<string, PreLoadMessage>) => boolean): Promise<void> {
    const rows = await read();
    if (!change(rows)) return;
    // A failed write costs the crash copy only; it never stops the send.
    saving = saving.then(() => writeJsonFileAtomic(filePath, [...rows.values()])).catch(onError);
    await saving;
  }

  const remove = (agentId: string, messageId: string) =>
    write((rows) => rows.delete(keyOf(agentId, messageId)));

  return {
    /** Runs `load` with the message saved. A load that fails refuses the send, so no copy stays. */
    async during<T>(message: PreLoadMessage, load: () => Promise<T>): Promise<T> {
      await write((rows) => {
        rows.set(keyOf(message.agentId, message.messageId), message);
        return true;
      });
      try {
        return await load();
      } finally {
        await remove(message.agentId, message.messageId);
      }
    },
    /** Call once at startup, before the message queues are restored. */
    async restore(
      store: Pick<AgentMessageQueueStore, "enqueue">,
      details: Pick<QueuedMessageDetailsStore, "record">,
    ): Promise<void> {
      for (const message of (await read()).values()) {
        const { agentId, messageId, text, attachments, fingerprint } = message;
        try {
          await details.record(agentId, messageId, message.details);
          const { status } = await store.enqueue({
            id: messageId,
            recipientId: agentId,
            enqueuedAt: new Date().toISOString(),
            text,
            attachments,
            source: null,
            unarchive: true,
            clearPendingPermissions: false,
            urgency: null,
            held: true,
            ...(fingerprint ? { fingerprint } : {}),
          });
          if (status === "inserted" || status === "duplicate") await remove(agentId, messageId);
        } catch (error) {
          onError(error);
        }
      }
    },
  };
}

export type PreLoadSaves = ReturnType<typeof createPreLoadSaves>;

/** Loads a chat for a person's message, keeping the message on disk if the chat is not loaded. */
export async function prepareKeepingMessage(input: {
  saves: PreLoadSaves | undefined;
  isLoaded: () => boolean;
  agentId: string;
  messageId: string;
  msg: {
    text: string;
    reasoningSummary?: QueuedMessageDetails["reasoningSummary"];
    queuedMessage?: { deviceName?: string | undefined } | undefined;
  };
  attachments: AgentAttachment[];
  fingerprint: string | undefined;
  taskMode: QueuedMessageDetails["taskMode"];
  /** A paired device that is not the owner, whose authority a queued turn checks again. */
  principalId: string | undefined;
  prepare: () => Promise<void>;
}): Promise<void> {
  const { saves, agentId, messageId, msg, attachments, fingerprint, taskMode, principalId } = input;
  // A Manager turn is admitted against its sender's connection, so it cannot wait in the queue.
  if (!saves || taskMode === "manager" || input.isLoaded()) return input.prepare();
  const deviceName = msg.queuedMessage?.deviceName;
  await saves.during(
    {
      agentId,
      messageId,
      text: msg.text,
      attachments,
      ...(fingerprint ? { fingerprint } : {}),
      details: {
        ...(deviceName ? { deviceName } : {}),
        ...(msg.reasoningSummary ? { reasoningSummary: msg.reasoningSummary } : {}),
        ...(taskMode ? { taskMode } : {}),
        ...(principalId ? { principalId } : {}),
      },
    },
    input.prepare,
  );
}
