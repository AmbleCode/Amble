import { fallbackCooldownMs } from "../../routing/amble-routing/index.js";

interface FailedStart {
  until: number;
  failures: number;
}

const MAX_CHATS = 500;

/**
 * Routing entries a chat could not start on. The reason can be the chat's own, such as a
 * permission mode the entry cannot match, so the pause covers that chat only and the connection
 * stays usable for every other one. In memory: a restart tries again.
 */
export class FailedStarts {
  private readonly chats = new Map<string, Map<string, FailedStart>>();

  /** The wait grows like any other failure without a reset time: a minute, doubling to an hour. */
  note(agentId: string, entryId: string, now = Date.now()): void {
    const entries = this.chats.get(agentId) ?? new Map<string, FailedStart>();
    const failures = entries.get(entryId)?.failures ?? 0;
    entries.set(entryId, {
      until: now + fallbackCooldownMs("error", failures),
      failures: failures + 1,
    });
    // Most recent last, so the chat left alone the longest goes first.
    this.chats.delete(agentId);
    this.chats.set(agentId, entries);
    if (this.chats.size > MAX_CHATS) {
      const [oldest] = this.chats.keys();
      this.chats.delete(oldest);
    }
  }

  paused(agentId: string, now = Date.now()): ReadonlySet<string> {
    const entries = this.chats.get(agentId) ?? new Map<string, FailedStart>();
    return new Set([...entries].filter(([, start]) => start.until > now).map(([id]) => id));
  }

  /** The entry started, or the chat stopped using routing. */
  clear(agentId: string, entryId?: string): void {
    if (entryId === undefined) this.chats.delete(agentId);
    else this.chats.get(agentId)?.delete(entryId);
  }
}
