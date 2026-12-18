/**
 * App-side trigger for host wake.
 *
 * The client is the sender: it broadcasts the magic packet from its own LAN
 * using a `WakeSender` over the cached grant targets. The server never sends
 * while the host is asleep. The trigger adds the bounds a UI needs: a cached
 * client sign-in gate, a cooldown, one in-flight attempt and a deadline that
 * turns a hung send into a typed `WAKE_SEND_FAILED` instead of a hang.
 *
 * Retries are spread over a few seconds, stop as soon as the host reconnects,
 * and end with an honest "no response" status when an observed host has not
 * come back instead of reporting an unverified success forever.
 */
import {
  HostWakeError,
  validWakeTargets,
  type HostWakeDenialCode,
  type WakeGrant,
  type WakeTarget,
} from "./contract";
import type { WakeSender } from "./sender-base";

export type { HostWakeDenialCode } from "./contract";

export type HostWakeStatus =
  | { readonly status: "idle" }
  | { readonly status: "waking" }
  | { readonly status: "sent"; readonly count: number }
  | { readonly status: "no-response" }
  | { readonly status: "denied"; readonly code: HostWakeDenialCode; readonly message: string };

/** User-facing strings. No host names, paths, MACs or credentials. */
export const HOST_WAKE_MESSAGES: Record<HostWakeDenialCode, string> = {
  ACCOUNT_AUTH_REQUIRED: "Sign in to Amble on this device to wake the computer.",
  WAKE_PERMISSION_DENIED: "Wake isn't set up. Open Wake setup to get started.",
  WAKE_UNAVAILABLE: "Wake is unavailable. Try again shortly or check Wake setup.",
  WAKE_SEND_FAILED: "Couldn't send the wake request. Check your network and try again.",
};

export const HOST_WAKE_NO_RESPONSE_MESSAGE =
  "Didn't connect. Check wake is enabled on the computer and both devices are on the same network, then try again.";

/** Times after the first send at which to repeat the bounded wake burst. */
export const WAKE_RETRY_DELAYS_MS = [0, 750, 1500, 2250, 3000] as const;
/** How long to watch for reconnection after the last retry before saying it did not come back. */
export const WAKE_RECONNECT_WAIT_MS = 1500;

export function isHostWakeDenialCode(value: unknown): value is HostWakeDenialCode {
  return (
    value === "ACCOUNT_AUTH_REQUIRED" ||
    value === "WAKE_PERMISSION_DENIED" ||
    value === "WAKE_UNAVAILABLE" ||
    value === "WAKE_SEND_FAILED"
  );
}

export function hostWakeDenialMessage(code: HostWakeDenialCode): string {
  return HOST_WAKE_MESSAGES[code];
}

export interface HostWakeTriggerDependencies {
  /** The cached grant (permission + host adapters) synced while both were signed in. */
  readonly readGrant: () => WakeGrant;
  /** Broadcasts the magic packet from this client. Supplied by the platform adapter or a fake. */
  readonly sender: WakeSender;
  /** Cached client sign-in state from the account owner. Synchronous; no I/O at wake time. */
  readonly account: { signedIn(): boolean };
  /** Optional host connection observer used to stop retries and report no response. */
  readonly isConnected?: () => boolean;
  /** Local restoration shares the send deadline and duplicate suppression. */
  readonly prepare?: (signal: AbortSignal) => Promise<void>;
  readonly now?: () => number;
  readonly cooldownMs?: number;
  readonly timeoutMs?: number;
  readonly retryDelaysMs?: readonly number[];
  readonly reconnectWaitMs?: number;
}

export interface HostWakeWakeOptions {
  /** Observed host connection state, read synchronously between retries. */
  readonly isConnected?: () => boolean;
}

function waitForSlice(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForProgress(
  ms: number,
  signal: AbortSignal,
  connected: () => boolean,
): Promise<"elapsed" | "stopped"> {
  if (ms <= 0) return connected() ? "stopped" : "elapsed";
  if (connected() || signal.aborted) return "stopped";
  let remaining = ms;
  while (remaining > 0) {
    const slice = Math.min(100, remaining);
    await waitForSlice(slice, signal);
    remaining -= slice;
    if (signal.aborted || connected()) return "stopped";
  }
  return "elapsed";
}

async function sendOneRound(
  sender: WakeSender,
  targets: readonly WakeTarget[],
  signal: AbortSignal,
): Promise<{ sent: number; denial: HostWakeError | null }> {
  try {
    const count = await sender.send(targets, signal);
    return { sent: count > 0 ? count : 0, denial: null };
  } catch (error) {
    const denial =
      error instanceof HostWakeError && isHostWakeDenialCode(error.code)
        ? error
        : new HostWakeError("WAKE_SEND_FAILED", "");
    if (signal.aborted) throw denial;
    return { sent: 0, denial };
  }
}

async function stoppedForConnection(
  ms: number,
  signal: AbortSignal,
  connected: () => boolean,
): Promise<boolean> {
  const waited = await waitForProgress(ms, signal, connected);
  if (signal.aborted) throw new HostWakeError("WAKE_SEND_FAILED", "");
  return waited === "stopped" && connected();
}

async function runWakeRounds(input: {
  sender: WakeSender;
  targets: readonly WakeTarget[];
  signal: AbortSignal;
  retryDelaysMs: readonly number[];
  reconnectWaitMs: number;
  isConnected: (() => boolean) | undefined;
  connected: () => boolean;
}): Promise<{ count: number; connected: boolean }> {
  const { sender, targets, signal, retryDelaysMs, reconnectWaitMs, isConnected, connected } = input;
  let sentCount = 0;
  let lastDenial: HostWakeError | null = null;
  let previousOffset = 0;
  for (let index = 0; index < retryDelaysMs.length; index += 1) {
    const offset = Math.max(0, retryDelaysMs[index] ?? previousOffset);
    if (index > 0 && (await stoppedForConnection(offset - previousOffset, signal, connected))) {
      break;
    }
    previousOffset = offset;
    if (signal.aborted) throw new HostWakeError("WAKE_SEND_FAILED", "");
    if (index > 0 && connected()) break;
    const round = await sendOneRound(sender, targets, signal);
    sentCount = Math.max(sentCount, round.sent);
    lastDenial = round.denial ?? lastDenial;
    if (connected() && sentCount > 0) break;
  }
  if (sentCount === 0) throw lastDenial ?? new HostWakeError("WAKE_SEND_FAILED", "");
  if (isConnected && !connected() && reconnectWaitMs > 0) {
    await waitForProgress(reconnectWaitMs, signal, connected);
    if (signal.aborted) throw new HostWakeError("WAKE_SEND_FAILED", "");
  }
  return { count: sentCount, connected: connected() };
}

function markDenied(
  code: HostWakeDenialCode,
  set: (next: HostWakeStatus) => HostWakeStatus,
): HostWakeStatus {
  return set({ status: "denied", code, message: hostWakeDenialMessage(code) });
}

function denyWakeError(
  error: unknown,
  set: (next: HostWakeStatus) => HostWakeStatus,
): HostWakeStatus {
  if (error instanceof HostWakeError && isHostWakeDenialCode(error.code)) {
    return markDenied(error.code, set);
  }
  return markDenied("WAKE_SEND_FAILED", set);
}

function finalWakeStatus(
  outcome: { kind: "timeout" } | { kind: "result"; count: number; connected: boolean },
  set: (next: HostWakeStatus) => HostWakeStatus,
  observed: boolean,
): HostWakeStatus {
  if (outcome.kind === "timeout" || !(outcome.count > 0)) {
    return markDenied("WAKE_SEND_FAILED", set);
  }
  if (observed && !outcome.connected) return set({ status: "no-response" });
  return set({ status: "sent", count: outcome.count });
}

export function createHostWakeTrigger(deps: HostWakeTriggerDependencies) {
  const now = deps.now ?? Date.now;
  const cooldownMs = deps.cooldownMs ?? 2000;
  const timeoutMs = deps.timeoutMs ?? 8000;
  const retryDelaysMs = deps.retryDelaysMs ?? WAKE_RETRY_DELAYS_MS;
  const reconnectWaitMs = deps.reconnectWaitMs ?? WAKE_RECONNECT_WAIT_MS;
  let state: HostWakeStatus = { status: "idle" };
  let lastAttemptAt = Number.NEGATIVE_INFINITY;
  let active: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (next: HostWakeStatus): HostWakeStatus => {
    state = next;
    for (const listener of listeners) listener();
    return next;
  };
  function targetsForAttempt() {
    if (!deps.account.signedIn()) throw new HostWakeError("ACCOUNT_AUTH_REQUIRED", "");
    const grant = deps.readGrant();
    if (!grant.allowed) throw new HostWakeError("WAKE_PERMISSION_DENIED", "");
    const targets = validWakeTargets(grant.targets);
    if (targets.length === 0 || now() - lastAttemptAt < cooldownMs)
      throw new HostWakeError("WAKE_UNAVAILABLE", "");
    lastAttemptAt = now();
    return targets;
  }

  return {
    get(): HostWakeStatus {
      return state;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async wake(options: HostWakeWakeOptions = {}): Promise<HostWakeStatus> {
      if (state.status === "waking") return state;
      const controller = new AbortController();
      active = controller;
      set({ status: "waking" });
      const isConnected = options.isConnected ?? deps.isConnected;
      const connected = () => isConnected?.() === true;
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const deadline = new Promise<{ kind: "timeout" }>((resolve) => {
          timer = setTimeout(() => {
            controller.abort();
            resolve({ kind: "timeout" });
          }, timeoutMs);
        });
        const attempt = (async () => {
          if (deps.prepare) await deps.prepare(controller.signal);
          if (controller.signal.aborted) throw new HostWakeError("WAKE_SEND_FAILED", "");
          const targets = targetsForAttempt();
          const result = await runWakeRounds({
            sender: deps.sender,
            targets,
            signal: controller.signal,
            retryDelaysMs,
            reconnectWaitMs,
            isConnected,
            connected,
          });
          return { kind: "result" as const, ...result };
        })();
        const outcome = await Promise.race([attempt, deadline]);
        if (active !== controller) return state;
        return finalWakeStatus(outcome, set, isConnected !== undefined);
      } catch (error) {
        if (active !== controller) return state;
        return denyWakeError(error, set);
      } finally {
        if (timer) clearTimeout(timer);
        if (active === controller) active = null;
      }
    },
    dispose(): void {
      active?.abort();
      active = null;
      state = { status: "idle" };
      listeners.clear();
    },
  };
}

export type HostWakeTrigger = ReturnType<typeof createHostWakeTrigger>;
