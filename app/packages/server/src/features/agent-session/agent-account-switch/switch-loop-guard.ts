import type { LimitInfo } from "../../routing/amble-routing/index.js";

/**
 * A cap on automatic account changes for one chat, across requests. One request already tries each
 * account once; without this, every new request, background wake or automatic continuation starts
 * the walk again and a chat can circle accounts that are all limited.
 *
 * The idea and the numbers (four changes in ten minutes) follow zerosub, MIT licensed. No code was
 * taken from it. One difference: a change to an account this chat has not been on within the
 * window is still allowed, so a long list always finishes its first pass.
 */
export const SWITCH_LOOP_LIMIT = 4;
export const SWITCH_LOOP_WINDOW_MS = 10 * 60_000;

interface Change {
  at: number;
  from: string;
  to: string;
}

interface ChatHistory {
  changes: Change[];
  limits: Map<string, { at: number; limit: LimitInfo }>;
}

export class SwitchLoopGuard {
  private readonly chats = new Map<string, ChatHistory>();

  constructor(private readonly now: () => number = Date.now) {}

  /** When this change may be made, if it may not be made now; null when it may. */
  blockedUntil(agentId: string, from: string, to: string): number | null {
    const changes = this.history(agentId).changes;
    // Another entry on the same account is not a change of account.
    if (from === to || changes.length < SWITCH_LOOP_LIMIT) return null;
    const visited = new Set([from, ...changes.flatMap((change) => [change.from, change.to])]);
    if (!visited.has(to)) return null;
    // Allowed again once fewer than the limit remain inside the window.
    return changes[changes.length - SWITCH_LOOP_LIMIT].at + SWITCH_LOOP_WINDOW_MS;
  }

  /** Changes made for this chat inside the window. */
  recentChanges(agentId: string): number {
    return this.history(agentId).changes.length;
  }

  record(agentId: string, from: string, to: string): void {
    if (from !== to) this.history(agentId).changes.push({ at: this.now(), from, to });
  }

  /** What an account answered when it failed this chat, for deciding when to try again. */
  noteLimit(agentId: string, accountId: string, limit: LimitInfo): void {
    this.history(agentId).limits.set(accountId, { at: this.now(), limit });
  }

  /** Reports still inside the window, or naming a reset that is still ahead. */
  limits(agentId: string): Map<string, LimitInfo> {
    return new Map([...this.history(agentId).limits].map(([id, report]) => [id, report.limit]));
  }

  /** The chat completed a reply, or the person changed how it switches. */
  clear(agentId: string): void {
    this.chats.delete(agentId);
  }

  private history(agentId: string): ChatHistory {
    let history = this.chats.get(agentId);
    if (!history) {
      history = { changes: [], limits: new Map() };
      this.chats.set(agentId, history);
    }
    const now = this.now();
    const oldest = now - SWITCH_LOOP_WINDOW_MS;
    history.changes = history.changes.filter((change) => change.at > oldest);
    for (const [id, { at, limit }] of history.limits)
      if (at <= oldest && !(limit.resetsAt !== undefined && limit.resetsAt > now))
        history.limits.delete(id);
    return history;
  }
}
