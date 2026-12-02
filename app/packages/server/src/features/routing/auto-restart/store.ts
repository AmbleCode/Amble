import path from "node:path";
import { z } from "zod";
import { copyAside, readJsonFileTolerant, writeJsonFileAtomic } from "../amble-routing/index.js";

const CURRENT_SCHEMA = 1;

const Pending = z.object({
  scheduleId: z.string().min(1),
  /** The connection the chat was on; a different one at fire time means the person moved it. */
  providerId: z.string().min(1),
  /** Which switching list was exhausted; turning it off cancels the continuation. */
  source: z.enum(["routing", "automatic"]),
  /** Set once the schedule service was allowed to send it. */
  sent: z.boolean().optional(),
});
const Chat = z.object({
  agentId: z.string().min(1),
  /** Continuations sent since the chat last completed a turn or heard from the person. */
  attempts: z.number().int().nonnegative(),
  pending: Pending.optional(),
});
const State = z.object({ schemaVersion: z.literal(CURRENT_SCHEMA), chats: z.array(Chat) });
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
  private readonly chats = new Map<string, ChatRestartState>();
  private persistDisabled = false;

  constructor(home: string, now: () => number = Date.now) {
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
    writeJsonFileAtomic(this.file, {
      schemaVersion: CURRENT_SCHEMA,
      chats: [...this.chats].map(([id, value]) => Object.assign({ agentId: id }, value)),
    });
  }
}
