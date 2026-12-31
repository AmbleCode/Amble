import { setTimeout as delay } from "node:timers/promises";
import { type DiscordIpc, discordIpcPaths, openDiscordIpc } from "./ipc.js";
import { DEFAULT_DISCORD_PRESENCE_SETTINGS, type DiscordPresenceSettings } from "./settings.js";

const RPC_TIMEOUT_MS = 2_000;
const CLEAR_TIMEOUT_MS = 500;
const UPDATE_INTERVAL_MS = 15_000;
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 30_000, 60_000];

export function createDiscordPresence({
  applicationId,
  countRunningAgents,
  paths = discordIpcPaths,
  updateIntervalMs = UPDATE_INTERVAL_MS,
  retryDelaysMs = RETRY_DELAYS_MS,
}: {
  applicationId: string;
  countRunningAgents: (signal: AbortSignal) => Promise<number | undefined>;
  paths?: () => readonly string[];
  updateIntervalMs?: number;
  retryDelaysMs?: readonly number[];
}) {
  let settings = DEFAULT_DISCORD_PRESENCE_SETTINGS;
  let session: AbortController | undefined;
  let pending = Promise.resolve();

  async function run(signal: AbortSignal, start: number): Promise<void> {
    let failedAttempts = 0;
    while (!signal.aborted) {
      const ipc = await openDiscordIpc(
        paths(),
        applicationId,
        AbortSignal.any([signal, AbortSignal.timeout(RPC_TIMEOUT_MS)]),
      );
      // A connection that lasted a full update interval can recover from a later drop.
      if (ipc && (await publish(ipc, signal, start))) failedAttempts = 0;
      const retryAfter = retryDelaysMs[failedAttempts++];
      if (retryAfter === undefined || !(await wait(retryAfter, signal))) return;
    }
  }

  async function publish(ipc: DiscordIpc, signal: AbortSignal, start: number): Promise<boolean> {
    const connected = AbortSignal.any([signal, ipc.closed]);
    let stable = false;
    let lastCount: number | undefined;
    let sentActivity = false;
    try {
      while (!connected.aborted) {
        const count = settings.shareAgentCount
          ? await readCount(countRunningAgents, connected)
          : undefined;
        if (connected.aborted) break;
        const validCount =
          settings.shareAgentCount &&
          typeof count === "number" &&
          Number.isSafeInteger(count) &&
          count >= 0
            ? count
            : undefined;
        if (!sentActivity || validCount !== lastCount) {
          const activity = {
            type: 0 as const,
            details: "Using Amble" as const,
            timestamps: { start },
            ...(validCount === undefined
              ? {}
              : {
                  state: validCount === 1 ? "1 agent running" : `${validCount} agents running`,
                }),
          };
          sentActivity = true;
          const accepted = await ipc.setActivity(
            activity,
            AbortSignal.any([connected, AbortSignal.timeout(RPC_TIMEOUT_MS)]),
          );
          if (!accepted) break;
          lastCount = validCount;
        }
        if (!(await wait(updateIntervalMs, connected))) break;
        stable = true;
      }
    } finally {
      if (sentActivity) await ipc.setActivity(null, AbortSignal.timeout(CLEAR_TIMEOUT_MS));
      ipc.close();
    }
    return stable;
  }

  return {
    update(next: DiscordPresenceSettings): void {
      settings = next;
      if (!next.enabled || !applicationId) {
        session?.abort();
        session = undefined;
      } else if (!session) {
        session = new AbortController();
        const { signal } = session;
        const start = Math.floor(Date.now() / 1000);
        // An old connection clears before a newly enabled session can publish.
        pending = pending.then(() => run(signal, start)).catch(() => undefined);
      }
    },
    stop(): Promise<void> {
      session?.abort();
      session = undefined;
      return pending;
    },
  };
}

function readCount(
  read: (signal: AbortSignal) => Promise<number | undefined>,
  signal: AbortSignal,
): Promise<number | undefined> {
  const sample = AbortSignal.any([signal, AbortSignal.timeout(RPC_TIMEOUT_MS)]);
  if (sample.aborted) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const abort = () => finish(undefined);
    const finish = (count: number | undefined) => {
      sample.removeEventListener("abort", abort);
      resolve(count);
    };
    sample.addEventListener("abort", abort, { once: true });
    void read(sample).then(finish, abort);
  });
}

async function wait(ms: number, signal: AbortSignal): Promise<boolean> {
  return delay(ms, true, { signal }).catch(() => false);
}
