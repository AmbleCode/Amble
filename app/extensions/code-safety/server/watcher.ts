import { fileChangeFrom, scan } from "./scan";
import { formatWarning, type Finding } from "./warning";

type Subscription = () => unknown;

/** The part of an Amble agent handle this plugin uses. */
export interface WatchedAgent {
  timeline: {
    subscribe(handler: (event: { event: { type: string } }) => void): Subscription;
  };
  send(
    text: string,
    options: { safeFollowup: true } | { activeTurnBehavior: "queue" },
  ): Promise<unknown>;
}

interface Watch {
  agent: WatchedAgent;
  release: Subscription;
  running: boolean;
  /** `rule` + path pairs already reported, so a fix that keeps the pattern does not loop. */
  seen: Set<string>;
  pending: Finding[];
  timer: ReturnType<typeof setTimeout> | null;
  sending: boolean;
}

export interface Watcher {
  turnStarted(agentId: string, agent: () => WatchedAgent): void;
  turnEnded(agentId: string, outcome: "completed" | "failed" | "canceled"): Promise<void>;
  forget(agentId: string): void;
  close(): void;
}

// Parallel edits land together; one message covers them.
export const BATCH_MS = 750;

export function createWatcher(log: (message: string) => void): Watcher {
  const watches = new Map<string, Watch>();

  async function sendDuringTurn(watch: Watch): Promise<void> {
    if (!watch.running || watch.sending || watch.pending.length === 0) return;
    const batch = watch.pending.splice(0);
    watch.sending = true;
    try {
      // safeFollowup steers the running turn and is refused rather than interrupting it.
      await watch.agent.send(formatWarning(batch), { safeFollowup: true });
    } catch (error) {
      // No mid-turn delivery on this provider, or a question is waiting: keep it for the turn end.
      log(`warning held until the reply ends: ${String(error)}`);
      watch.pending.unshift(...batch);
    } finally {
      watch.sending = false;
    }
  }

  function onItem(watch: Watch, item: unknown): void {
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
      void sendDuringTurn(watch);
    }, BATCH_MS);
  }

  function forget(agentId: string): void {
    const watch = watches.get(agentId);
    if (!watch) return;
    watches.delete(agentId);
    if (watch.timer) clearTimeout(watch.timer);
    watch.release();
  }

  return {
    turnStarted(agentId, agent) {
      const existing = watches.get(agentId);
      if (existing) {
        existing.running = true;
        return;
      }
      const handle = agent();
      const watch: Watch = {
        agent: handle,
        release: () => undefined,
        running: true,
        seen: new Set(),
        pending: [],
        timer: null,
        sending: false,
      };
      watches.set(agentId, watch);
      watch.release = handle.timeline.subscribe(({ event }) => {
        if (event.type === "error") return forget(agentId);
        if (event.type === "timeline") onItem(watch, (event as { item?: unknown }).item);
      });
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
        await watch.agent.send(formatWarning(batch), { activeTurnBehavior: "queue" });
      } catch (error) {
        log(`warning could not be delivered: ${String(error)}`);
      }
    },
    forget,
    close() {
      for (const agentId of watches.keys()) forget(agentId);
    },
  };
}
