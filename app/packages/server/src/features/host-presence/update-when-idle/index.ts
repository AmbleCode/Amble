// Amble: holds a host update until no agent is working (ADR note update-when-idle.md).
// The settle window follows Paseo pull request getpaseo/paseo#13444 (Apache-2.0).

/** Agents must stay idle this long, so a handoff between two turns is not taken for idle. */
export const IDLE_UPDATE_SETTLE_MS = 3_000;
const IDLE_UPDATE_POLL_MS = 1_000;

export interface UpdateWhenIdleHost {
  /** The host's "Wait for agents before updating" setting, read live. */
  enabled(): boolean;
  /** Agents whose work a restart would cut off. */
  busyAgentCount(): number;
}

export interface UpdateWhenIdleTiming {
  settleMs?: number;
  pollMs?: number;
}

export function mustWaitForAgents(
  host: UpdateWhenIdleHost | undefined,
): host is UpdateWhenIdleHost {
  return host !== undefined && host.enabled() && host.busyAgentCount() > 0;
}

/**
 * Resolves "idle" once no agent has worked for the settle window, or "switched_off" as soon as
 * the setting is turned off. There is no timeout: a host that is never idle keeps waiting.
 */
export function waitForIdleAgents(
  host: UpdateWhenIdleHost,
  timing: UpdateWhenIdleTiming = {},
): Promise<"idle" | "switched_off"> {
  const settleMs = timing.settleMs ?? IDLE_UPDATE_SETTLE_MS;
  const pollMs = timing.pollMs ?? IDLE_UPDATE_POLL_MS;
  return new Promise((resolve) => {
    let idleSince: number | null = null;
    const check = () => {
      if (!host.enabled()) return resolve("switched_off");
      if (host.busyAgentCount() > 0) idleSince = null;
      else idleSince ??= Date.now();
      if (idleSince !== null && Date.now() - idleSince >= settleMs) return resolve("idle");
      // The daemon stays alive for its listeners; a waiting update must not keep it from exiting.
      setTimeout(check, pollMs).unref();
    };
    check();
  });
}

/** One waiting update per host, shared by every client session. */
export class IdleUpdateQueue {
  private waiting = false;

  get isWaiting(): boolean {
    return this.waiting;
  }

  /** Runs `update` once the agents are idle. A second call while one waits is ignored. */
  async schedule(
    host: UpdateWhenIdleHost,
    update: () => Promise<void>,
    timing?: UpdateWhenIdleTiming,
  ): Promise<void> {
    if (this.waiting) return;
    this.waiting = true;
    let outcome: "idle" | "switched_off";
    try {
      outcome = await waitForIdleAgents(host, timing);
    } finally {
      this.waiting = false;
    }
    if (outcome === "idle") await update();
  }
}

export const idleUpdateQueue = new IdleUpdateQueue();
