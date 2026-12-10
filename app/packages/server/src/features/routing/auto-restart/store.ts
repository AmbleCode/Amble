import path from "node:path";
import { z } from "zod";
import { copyAside, readJsonFileTolerant, writeJsonFileAtomic } from "../amble-routing/index.js";

/** 2 added the `same-account` source. A version 1 file is read and kept aside once. */
const CURRENT_SCHEMA = 2;

const Pending = z.object({
  scheduleId: z.string().min(1),
  /** The connection the chat was on; a different one at fire time means the person moved it. */
  providerId: z.string().min(1),
  /**
   * Which switching list was exhausted; turning it off cancels the continuation. `same-account`
   * is a chat whose "When a limit is hit" policy waits on the account it is on.
   */
  source: z.enum(["routing", "automatic", "same-account"]),
  /** When the request was interrupted and this continuation was planned. */
  plannedAt: z.number().int().nonnegative().optional(),
  /** The provider reset the chat is waiting on, before the grace delay. */
  resetsAt: z.number().int().nonnegative().optional(),
  /** Set once the schedule service was allowed to send it. */
  sent: z.boolean().optional(),
});
const Chat = z.object({
  agentId: z.string().min(1),
  /** Continuations sent since the chat last completed a turn or heard from the person. */
  attempts: z.number().int().nonnegative(),
  pending: Pending.optional(),
});
const State = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(CURRENT_SCHEMA)]),
  chats: z.array(Chat),
});
const VersionOnly = z.object({ schemaVersion: z.number() });

export type PendingRestart = z.infer<typeof Pending>;
export interface ChatRestartState {
  attempts: number;
  pending?: PendingRestart;
}

/**
 * Which schedule belongs to which chat. The schedule service owns the timing and persistence of
 * the continuation itself; this holds only the association. Opening never throws: losing it only
 * means a pending continuation is not sent.
 */
export class AutoRestartStore {
  private readonly file: string;
  private readonly now: () => number;
  private readonly chats = new Map<string, ChatRestartState>();
  private persistDisabled = false;
  /** Set while the file on disk is version 1; it is copied aside before the first rewrite. */
  private previousVersion = false;

  constructor(home: string, now: () => number = Date.now) {
    this.now = now;
    this.file = path.join(home, "auto-restart.json");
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
        for (const { agentId, ...chat } of parsed.data.chats) this.chats.set(agentId, chat);
        this.previousVersion = parsed.data.schemaVersion < CURRENT_SCHEMA;
        return;
      }
    }
    if (copyAside(this.file, now()) === null) this.persistDisabled = true;
  }

  get(agentId: string): ChatRestartState | undefined {
    return this.chats.get(agentId);
  }

  pendingChats(): string[] {
    return [...this.chats].filter(([, chat]) => chat.pending).map(([agentId]) => agentId);
  }

  /** A state with nothing to remember is removed. */
  set(agentId: string, chat: ChatRestartState): void {
    if (chat.attempts === 0 && !chat.pending) {
      if (!this.chats.delete(agentId)) return;
    } else this.chats.set(agentId, chat);
    if (this.persistDisabled) return;
    if (this.previousVersion) {
      // An older Amble cannot read the new version; keep what it wrote next to it.
      if (copyAside(this.file, this.now(), "v1") === null) {
        this.persistDisabled = true;
        return;
      }
      this.previousVersion = false;
    }
    writeJsonFileAtomic(this.file, {
      schemaVersion: CURRENT_SCHEMA,
      chats: [...this.chats].map(([id, value]) => Object.assign({ agentId: id }, value)),
    });
  }
}
