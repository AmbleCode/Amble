import { CHAT_DRAIN_INTERRUPT_GRACE_MS } from "./budget.js";

/** The slice of the channel-agent and slack-agent services the host stop needs. */
export interface DrainableChatAgent {
  beginDrain(): void;
  /** Stop fetching new platform updates; bounded and never throws. */
  stopInbound?(): Promise<void>;
  activeWork(): { turns: number; running: number };
  waitForIdle(options: {
    signal?: AbortSignal;
    warnEveryMs?: number;
    pollMs?: number;
    onWaiting?: (work: { turns: number; running: number }) => void;
  }): Promise<boolean>;
  interruptActive(): Promise<number>;
}

export interface ChatDrainLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface ChatDrainResult {
  /** True when every agent finished its admitted work on its own. */
  clean: boolean;
  /** Agents whose turns were cut short, by name, with how many. */
  interrupted: Record<string, number>;
  /** Agents still busy after the notice grace; the stop proceeds anyway. */
  stillBusy: string[];
}

/**
 * Orderly host stop for chat agents: refuse new messages (they get a notice, `/stop` stays
 * honored), wait up to `timeoutMs` for admitted turns, then cut what remains short so each
 * chat is told to send again, and give those notices `graceMs`. Never throws and never waits
 * longer than `timeoutMs + graceMs` plus the services' own bounded cancellation, so the caller
 * can always go on to force-stop. Counts only are logged: no identifiers, no message text.
 */
export async function drainChatAgents(
  agents: Record<string, DrainableChatAgent | undefined>,
  options: {
    timeoutMs: number;
    graceMs?: number;
    warnEveryMs?: number;
    pollMs?: number;
    log: ChatDrainLogger;
  },
): Promise<ChatDrainResult> {
  const named = Object.entries(agents).filter(
    (entry): entry is [string, DrainableChatAgent] => entry[1] !== undefined,
  );
  const result: ChatDrainResult = { clean: true, interrupted: {}, stillBusy: [] };
  if (named.length === 0) return result;
  for (const [, agent] of named) agent.beginDrain();
  // Drain order: admission is withdrawn first (new messages are held), then fetchers stop
  // so later updates stay on the platform for the next start. Egress stays up for admitted work.
  await Promise.all(
    named.map(async ([name, agent]) => {
      try {
        await agent.stopInbound?.();
      } catch (error) {
        options.log.warn({ agent: name, err: error }, "Stopping chat-agent inbound failed");
      }
    }),
  );
  const busy = () => named.filter(([, agent]) => agent.activeWork().turns > 0);
  const waitAll = async (ms: number, warn: boolean) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(0, ms));
    try {
      const outcomes = await Promise.all(
        named.map(async ([name, agent]) => {
          if (ms <= 0) return agent.activeWork().turns === 0;
          try {
            return await agent.waitForIdle({
              signal: controller.signal,
              ...(options.warnEveryMs !== undefined ? { warnEveryMs: options.warnEveryMs } : {}),
              ...(options.pollMs !== undefined ? { pollMs: options.pollMs } : {}),
              ...(warn
                ? {
                    onWaiting: (work: { turns: number; running: number }) =>
                      options.log.info(
                        { agent: name, ...work },
                        "Waiting for chat-agent turns to finish before stopping",
                      ),
                  }
                : {}),
            });
          } catch {
            return false;
          }
        }),
      );
      return outcomes.every(Boolean);
    } finally {
      clearTimeout(timer);
    }
  };
  if (await waitAll(options.timeoutMs, true)) return result;
  result.clean = false;
  options.log.warn(
    {
      timeoutMs: options.timeoutMs,
      work: Object.fromEntries(busy().map(([name, agent]) => [name, agent.activeWork()])),
    },
    "Chat-agent turns did not finish in time; interrupting them",
  );
  for (const [name, agent] of busy()) {
    try {
      result.interrupted[name] = await agent.interruptActive();
    } catch (error) {
      options.log.warn({ agent: name, err: error }, "Interrupting chat-agent turns failed");
    }
  }
  if (!(await waitAll(options.graceMs ?? CHAT_DRAIN_INTERRUPT_GRACE_MS, false))) {
    result.stillBusy = busy().map(([name]) => name);
    options.log.warn(
      { agents: result.stillBusy },
      "Chat-agent turns were still ending when the stop went ahead",
    );
  }
  return result;
}
