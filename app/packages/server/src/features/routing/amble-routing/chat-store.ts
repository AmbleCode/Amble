import path from "node:path";
import { z } from "zod";
import { AmbleRoutingStrategySchema } from "@getpaseo/protocol/amble-routing";
import type { ChatRoutingState } from "./chat-state.js";
import { copyAside, readJsonFileTolerant, writeJsonFileAtomic } from "./json-file.js";

const CURRENT_SCHEMA = 1;
const MAX_CHATS = 5000;

const ChatRecord = z.object({
  agentId: z.string().min(1).max(200),
  entryId: z.string().min(1).max(200).nullable(),
  /** Services that already hold this chat's history, as disclosed by the host. */
  services: z.array(z.string().min(1).max(200)).max(100),
  /** Added with routing modes. Older records omit it and keep the priority behavior. */
  strategy: AmbleRoutingStrategySchema.optional(),
  at: z.number(),
  modeCeiling: z.number().int().min(1).max(4).optional(),
});
const State = z.object({
  schemaVersion: z.literal(CURRENT_SCHEMA),
  chats: z.array(ChatRecord).max(MAX_CHATS),
});
const VersionOnly = z.object({ schemaVersion: z.number() });

export interface ChatRoutingUpdate {
  entryId: string | null;
  services: Iterable<string>;
  strategy?: ChatRoutingState["strategy"];
  modeCeiling?: number;
}

/**
 * Which chats the host routes, which entry each is on, and which services hold its history.
 * This is host state, not chat labels: a label can be written by any client with write access, so
 * it can never decide whether a chat is routed or whether history was already disclosed.
 *
 * Opening never throws; an unreadable file is copied aside and the store starts empty, and a file
 * written by a newer Amble is used in memory but never written over.
 */
export class RoutingChatStore {
  private readonly file: string;
  private readonly now: () => number;
  private chats = new Map<string, z.infer<typeof ChatRecord>>();
  private persistDisabled = false;

  constructor(options: { home: string; now?: () => number }) {
    this.file = path.join(options.home, "amble-routing-chats.json");
    this.now = options.now ?? Date.now;
    const read = readJsonFileTolerant(this.file);
    if (read.kind === "missing") return;
    if (read.kind === "ok") {
      const version = VersionOnly.safeParse(read.value);
      if (version.success && version.data.schemaVersion > CURRENT_SCHEMA) {
        this.persistDisabled = true;
        return;
      }
      const parsed = State.safeParse(read.value);
      if (parsed.success) {
        for (const chat of parsed.data.chats) this.chats.set(chat.agentId, chat);
        return;
      }
    }
    if (copyAside(this.file, this.now()) === null) this.persistDisabled = true;
  }

  has(agentId: string): boolean {
    return this.chats.has(agentId);
  }

  get(agentId: string): ChatRoutingState | null {
    const chat = this.chats.get(agentId);
    return chat
      ? {
          currentEntryId: chat.entryId,
          usedServices: new Set(chat.services),
          ...(chat.strategy ? { strategy: chat.strategy } : {}),
          ...(chat.modeCeiling !== undefined ? { modeCeiling: chat.modeCeiling } : {}),
        }
      : null;
  }

  /** Start routing a chat, or replace its state. Called only by host code. */
  set(agentId: string, update: ChatRoutingUpdate): void {
    this.chats.set(agentId, {
      agentId,
      entryId: update.entryId,
      services: [...new Set(update.services)].slice(0, 100),
      ...(update.strategy ? { strategy: update.strategy } : {}),
      at: this.now(),
      ...(update.modeCeiling !== undefined ? { modeCeiling: update.modeCeiling } : {}),
    });
    if (this.chats.size > MAX_CHATS) {
      const oldest = [...this.chats.values()].sort((a, b) => a.at - b.at)[0];
      if (oldest) this.chats.delete(oldest.agentId);
    }
    this.persist();
  }

  /** Stop routing a chat (an explicit manual choice, or the chat was deleted). */
  leave(agentId: string): boolean {
    const removed = this.chats.delete(agentId);
    if (removed) this.persist();
    return removed;
  }

  private persist(): void {
    if (this.persistDisabled) return;
    try {
      writeJsonFileAtomic(this.file, {
        schemaVersion: CURRENT_SCHEMA,
        chats: [...this.chats.values()],
      });
    } catch {
      // The in-memory state still applies for this run.
    }
  }
}
