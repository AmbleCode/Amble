// Reactions on chat messages: the person's reactions reach the agent once, at the
// start of the chat's next turn, a reaction never starts a turn, one taken back before that turn is
// never mentioned, and the agent can react back to the person's latest message.
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { MESSAGE_REACTION_DIAGNOSTIC_CODES as CODES } from "@getpaseo/protocol/errors";
import { MESSAGE_REACTION_EMOJI, type MessageReaction } from "@getpaseo/protocol/message-reactions";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { parseAgentMessages } from "../../../server/agent/agent-messages/envelope.js";

export const MAX_REACTIONS_PER_AGENT = 200;
const MAX_EXCERPT_LENGTH = 160;
const AGENT_ID = /^[A-Za-z0-9_-]{1,128}$/;

const StoredSchema = z.object({
  version: z.literal(1),
  reactions: z.array(
    z.object({
      messageId: z.string(),
      emoji: z.string(),
      by: z.enum(["person", "agent"]),
      at: z.string(),
      /** Set once the agent has been told about a person's reaction. */
      delivered: z.boolean().optional(),
    }),
  ),
});

type StoredReaction = z.infer<typeof StoredSchema>["reactions"][number];

export class MessageReactionError extends Error {
  constructor(readonly code: (typeof CODES)[keyof typeof CODES]) {
    super(code);
    this.name = "MessageReactionError";
  }
}

export interface MessageReactionsDependencies {
  /** One JSON file per agent lives here. */
  directory: string;
  /** The agent's current timeline, loading the agent when needed. */
  readItems(agentId: string): Promise<readonly AgentTimelineItem[]>;
  warn(error: unknown, message: string): void;
  now?: () => Date;
}

type ChangeListener = (agentId: string, reactions: MessageReaction[]) => void;

export class MessageReactionsService {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly listeners = new Set<ChangeListener>();

  constructor(private readonly dependencies: MessageReactionsDependencies) {}

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(agentId: string): Promise<MessageReaction[]> {
    return this.inOrder(agentId, async () => (await this.read(agentId)).map(toWire));
  }

  /** The person's reaction on one of the agent's replies; null takes it back. */
  setByPerson(
    agentId: string,
    messageId: string,
    emoji: string | null,
  ): Promise<MessageReaction[]> {
    return this.inOrder(agentId, async () => {
      if (emoji !== null) {
        assertEmoji(emoji);
        const items = await this.dependencies.readItems(agentId);
        if (replyText(items, messageId) === null) throw new MessageReactionError(CODES.NOT_FOUND);
      }
      return this.replace(agentId, { messageId, by: "person", emoji });
    });
  }

  /** The agent's reaction on the latest message the person sent; null takes it back. */
  setByAgent(agentId: string, emoji: string | null): Promise<MessageReaction[]> {
    return this.inOrder(agentId, async () => {
      if (emoji !== null) assertEmoji(emoji);
      const messageId = latestPersonMessageId(await this.dependencies.readItems(agentId));
      if (!messageId) throw new MessageReactionError(CODES.NOT_FOUND);
      return this.replace(agentId, { messageId, by: "agent", emoji });
    });
  }

  /**
   * What to tell the agent at the start of a turn, or null. Each reaction is returned once. One on a
   * reply that is no longer in the conversation (a rewind) is dropped without being mentioned.
   */
  takeTurnNote(agentId: string, isCurrent: () => boolean): Promise<string | null> {
    return this.inOrder(agentId, async () => {
      const reactions = await this.read(agentId);
      const waiting = reactions.filter((entry) => entry.by === "person" && !entry.delivered);
      if (waiting.length === 0) return null;
      const items = await this.dependencies.readItems(agentId);
      const lines = waiting.flatMap((entry) => {
        const text = replyText(items, entry.messageId);
        return text === null
          ? []
          : [`- ${entry.emoji} on your reply that begins ${JSON.stringify(excerpt(text))}`];
      });
      if (!isCurrent()) return null;
      for (const entry of waiting) entry.delivered = true;
      await this.write(agentId, reactions);
      if (lines.length === 0) return null;
      return [
        "[Amble: since your last turn the person reacted to your earlier replies. This is quiet feedback, not a request; mention it only if it matters.]",
        ...lines,
      ].join("\n");
    });
  }

  private async replace(
    agentId: string,
    change: { messageId: string; by: StoredReaction["by"]; emoji: string | null },
  ): Promise<MessageReaction[]> {
    const reactions = await this.read(agentId);
    const index = reactions.findIndex(
      (entry) => entry.messageId === change.messageId && entry.by === change.by,
    );
    const current = index >= 0 ? reactions[index] : undefined;
    if ((current?.emoji ?? null) === change.emoji) return reactions.map(toWire);
    if (index >= 0) reactions.splice(index, 1);
    if (change.emoji !== null) {
      reactions.push({
        messageId: change.messageId,
        emoji: change.emoji,
        by: change.by,
        at: (this.dependencies.now?.() ?? new Date()).toISOString(),
      });
    }
    const kept = reactions.slice(-MAX_REACTIONS_PER_AGENT);
    await this.write(agentId, kept);
    const wire = kept.map(toWire);
    for (const listener of this.listeners) listener(agentId, wire);
    return wire;
  }

  /** One operation at a time per agent, so a read and its write never interleave with another. */
  private inOrder<T>(agentId: string, run: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(agentId) ?? Promise.resolve();
    const next = previous.then(run, run);
    const settled = next.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(agentId, settled);
    void settled.then(() => {
      if (this.queues.get(agentId) === settled) this.queues.delete(agentId);
      return undefined;
    });
    return next;
  }

  private file(agentId: string): string {
    if (!AGENT_ID.test(agentId)) throw new MessageReactionError(CODES.INVALID);
    return path.join(this.dependencies.directory, `${agentId}.json`);
  }

  private async read(agentId: string): Promise<StoredReaction[]> {
    const file = this.file(agentId);
    let text: string;
    try {
      text = await fs.readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      this.dependencies.warn(error, "Message reactions are unreadable");
      throw new MessageReactionError(CODES.UNAVAILABLE);
    }
    try {
      return StoredSchema.parse(JSON.parse(text)).reactions;
    } catch (error) {
      this.dependencies.warn(error, "Message reactions file is damaged; it was moved aside");
      await fs.rename(file, `${file}.corrupt`);
      return [];
    }
  }

  private async write(agentId: string, reactions: StoredReaction[]): Promise<void> {
    await writeJsonFileAtomic(this.file(agentId), { version: 1, reactions });
  }
}

function toWire({ messageId, emoji, by, at }: StoredReaction): MessageReaction {
  return { messageId, emoji, by, at };
}

function assertEmoji(emoji: string): void {
  if (!(MESSAGE_REACTION_EMOJI as readonly string[]).includes(emoji)) {
    throw new MessageReactionError(CODES.INVALID);
  }
}

/** The whole text of one reply, or null when the conversation has no such reply. */
function replyText(items: readonly AgentTimelineItem[], messageId: string): string | null {
  const chunks = items.flatMap((item) =>
    item.type === "assistant_message" && item.messageId === messageId ? [item.text] : [],
  );
  return chunks.length > 0 ? chunks.join("") : null;
}

/** The newest message a person wrote: not one an agent, a schedule or the host sent. */
function latestPersonMessageId(items: readonly AgentTimelineItem[]): string | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item?.type !== "user_message" || !item.messageId) continue;
    if (item.text.startsWith("<paseo-system")) {
      const messages = parseAgentMessages(item.text);
      if (!messages?.every((message) => message.source === null)) continue;
    }
    return item.messageId;
  }
  return null;
}

function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > MAX_EXCERPT_LENGTH ? `${line.slice(0, MAX_EXCERPT_LENGTH)}…` : line;
}
