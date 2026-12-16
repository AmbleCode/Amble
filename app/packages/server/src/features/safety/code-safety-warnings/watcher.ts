import { fileChangeFrom, scan } from "./scan.js";
import { formatWarning, type Finding } from "./warning.js";

export interface WatchedAgents {
  /** Add the text to the running reply. False when this agent cannot take it right now. */
  steer(agentId: string, text: string): Promise<boolean>;
  /** Deliver the text once the agent is free. */
  afterReply(agentId: string, text: string): Promise<void>;
}

interface Watch {
  running: boolean;
  /** `rule` + path pairs already reported, so a fix that keeps the pattern does not loop. */
  seen: Set<string>;
  pending: Finding[];
  timer: ReturnType<typeof setTimeout> | null;
  sending: boolean;
}

export interface Watcher {
  turnStarted(agentId: string): void;
  item(agentId: string, item: unknown): void;
  turnEnded(agentId: string, outcome: "completed" | "failed" | "canceled"): Promise<void>;
  forget(agentId: string): void;
  close(): void;
}

// Parallel edits land together; one message covers them.
export const BATCH_MS = 750;

export function createWatcher(
  agents: WatchedAgents,
  warn: (error: unknown, message: string) => void,
): Watcher {
  const watches = new Map<string, Watch>();

  async function sendDuringTurn(agentId: string, watch: Watch): Promise<void> {
    if (!watch.running || watch.sending || watch.pending.length === 0) return;
    const batch = watch.pending.splice(0);
    watch.sending = true;
    try {
      if (!(await agents.steer(agentId, formatWarning(batch)))) watch.pending.unshift(...batch);
    } catch (error) {
      warn(error, "Code safety warning held until the reply ends");
      watch.pending.unshift(...batch);
    } finally {
      watch.sending = false;
    }
  }

  function forget(agentId: string): void {
    const watch = watches.get(agentId);
    if (!watch) return;
    watches.delete(agentId);
    if (watch.timer) clearTimeout(watch.timer);
  }

  return {
    turnStarted(agentId) {
      const existing = watches.get(agentId);
      if (existing) {
        existing.running = true;
        return;
      }
      watches.set(agentId, {
        running: true,
        seen: new Set(),
        pending: [],
        timer: null,
        sending: false,
      });
    },
    item(agentId, item) {
      const watch = watches.get(agentId);
      // History loaded outside a reply is not something the agent just wrote.
      if (!watch?.running) return;
      const change = fileChangeFrom(item);
      if (!change) return;
      let added = false;
      for (const rule of scan(change)) {
        const key = `${rule.name}\0${change.path}`;
        if (watch.seen.has(key)) continue;
        watch.seen.add(key);
        watch.pending.push({ path: change.path, rule: rule.name, reminder: rule.reminder });
        added = true;
      }
      if (!added || watch.timer) return;
      watch.timer = setTimeout(() => {
        watch.timer = null;
        void sendDuringTurn(agentId, watch);
      }, BATCH_MS);
    },
    async turnEnded(agentId, outcome) {
      const watch = watches.get(agentId);
      if (!watch) return;
      watch.running = false;
      if (watch.timer) clearTimeout(watch.timer);
      watch.timer = null;
      const batch = watch.pending.splice(0);
      // A reply the person stopped, or one that failed, is not restarted by a warning.
      if (batch.length === 0 || outcome !== "completed") return;
      try {
        await agents.afterReply(agentId, formatWarning(batch));
      } catch (error) {
        warn(error, "Code safety warning could not be delivered");
      }
    },
    forget,
    close() {
      for (const agentId of watches.keys()) forget(agentId);
    },
  };
}
