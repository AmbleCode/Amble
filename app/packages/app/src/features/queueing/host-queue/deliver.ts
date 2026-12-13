import {
  heldKey,
  heldTargets,
  readHeld,
  releaseHeld,
  releaseHeldHost,
  updateHeld,
  type HeldMessage,
  type HeldTarget,
} from "./hold";

export const HELD_RETRY_DELAYS_MS = [5_000, 20_000, 60_000] as const;
/** A turn-end event can be missed (backgrounded app, relay reconnect), so look again. */
export const HELD_RECHECK_MS = 15_000;

export interface HeldPorts {
  /** Nothing can leave this device until the host is reachable and the chat is known. */
  isReady(target: HeldTarget): boolean;
  /** Whether the host's queue can keep this message as the person wrote it. */
  canQueueOnHost(target: HeldTarget, message: HeldMessage): boolean;
  isAgentBusy(target: HeldTarget): boolean;
  queueOnHost(target: HeldTarget, message: HeldMessage): Promise<void>;
  /** For hosts whose queue cannot keep the message: an ordinary send once the agent is idle. */
  sendDirect(target: HeldTarget, message: HeldMessage): Promise<void>;
}

/** Hands held messages on, oldest first and one at a time per chat. */
export function createHeldDelivery(ports: HeldPorts) {
  /** Per chat, the id being handed over, or null while the next one is being picked. */
  const inFlight = new Map<string, string | null>();
  const retries = new Map<string, ReturnType<typeof setTimeout>>();
  let recheck: ReturnType<typeof setTimeout> | null = null;

  function clearRetry(key: string): void {
    const timer = retries.get(key);
    if (timer) clearTimeout(timer);
    retries.delete(key);
  }

  function arm(): void {
    if (recheck || heldTargets().length === 0) return;
    recheck = setTimeout(() => {
      recheck = null;
      flushAll();
    }, HELD_RECHECK_MS);
  }

  function fail(target: HeldTarget, message: HeldMessage, error: unknown): void {
    const attempts = message.attempts + 1;
    updateHeld(target, message.id, {
      attempts,
      error: error instanceof Error ? error.message : String(error),
    });
    const delay = HELD_RETRY_DELAYS_MS[attempts - 1];
    if (delay === undefined) return;
    const key = heldKey(target);
    clearRetry(key);
    retries.set(
      key,
      setTimeout(() => {
        retries.delete(key);
        void flush(target);
      }, delay),
    );
  }

  /** Sends what it can. Resolves once this chat has nothing it can hand on right now. */
  async function flush(target: HeldTarget): Promise<void> {
    const key = heldKey(target);
    arm();
    if (inFlight.has(key) || retries.has(key)) return;
    inFlight.set(key, null);
    try {
      for (;;) {
        const message = readHeld(target)[0];
        if (!message || !ports.isReady(target)) return;
        // Three refusals: it waits for the person, and what is behind it waits too.
        if (message.attempts > HELD_RETRY_DELAYS_MS.length) return;
        inFlight.set(key, message.id);
        const onHost = ports.canQueueOnHost(target, message);
        if (!onHost && ports.isAgentBusy(target)) return;
        try {
          if (onHost) await ports.queueOnHost(target, message);
          else await ports.sendDirect(target, message);
        } catch (error) {
          // The host already has this id from an earlier attempt that lost its answer.
          if (!(error instanceof Error) || !error.message.includes("agent_request_key_conflict")) {
            fail(target, message, error);
            return;
          }
        }
        releaseHeld(target, message.id);
        // A direct send opens a turn; the next message waits for it to end.
        if (!onHost) return;
      }
    } finally {
      inFlight.delete(key);
    }
  }

  function flushHost(serverId: string): void {
    for (const target of heldTargets()) if (target.serverId === serverId) void flush(target);
  }

  function flushAll(): void {
    for (const target of heldTargets()) void flush(target);
  }

  return {
    flush,
    flushHost,
    flushAll,
    /**
     * Takes a message out for the person to send or edit. Null while it is being handed over,
     * so it can never go out twice.
     */
    take(target: HeldTarget, messageId: string): { message: HeldMessage; index: number } | null {
      const key = heldKey(target);
      const index = readHeld(target).findIndex((message) => message.id === messageId);
      if (index < 0 || inFlight.get(key) === messageId) return null;
      clearRetry(key);
      const message = releaseHeld(target, messageId);
      return message ? { message, index } : null;
    },
    /** A fresh connection restarts the backoff. */
    reconnected(serverId: string): void {
      for (const target of heldTargets()) {
        if (target.serverId !== serverId) continue;
        clearRetry(heldKey(target));
        for (const message of readHeld(target)) updateHeld(target, message.id, { attempts: 0 });
      }
      flushHost(serverId);
    },
    clearHost(serverId: string): void {
      for (const target of heldTargets()) {
        if (target.serverId === serverId) clearRetry(heldKey(target));
      }
      releaseHeldHost(serverId);
    },
    close(): void {
      for (const timer of retries.values()) clearTimeout(timer);
      retries.clear();
      if (recheck) clearTimeout(recheck);
      recheck = null;
    },
  };
}

export type HeldDelivery = ReturnType<typeof createHeldDelivery>;
