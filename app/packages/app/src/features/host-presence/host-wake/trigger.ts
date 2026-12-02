/**
 * App-side trigger for host wake.
 *
 * The client is the sender: it broadcasts the magic packet from its own LAN
 * using a `WakeSender` over the cached grant targets. The server never sends
 * while the host is asleep. The trigger adds the bounds a UI needs: a cached
 * client sign-in gate, a cooldown, one in-flight attempt and a deadline that
 * turns a hung send into a typed `WAKE_SEND_FAILED` instead of a hang.
 *
 * A successful send is reported as **sent** with the number of targets — never
 * as "computer awake". Connection retry remains the readiness check.
 */
import {
  HostWakeError,
  validWakeTargets,
  type HostWakeDenialCode,
  type WakeGrant,
} from "./contract";
import type { WakeSender } from "./sender-base";

export type { HostWakeDenialCode } from "./contract";

export type HostWakeStatus =
  | { readonly status: "idle" }
  | { readonly status: "waking" }
  | { readonly status: "sent"; readonly count: number }
  | { readonly status: "denied"; readonly code: HostWakeDenialCode; readonly message: string };

/** User-facing strings. No host names, paths, MACs or credentials. */
export const HOST_WAKE_MESSAGES: Record<HostWakeDenialCode, string> = {
  ACCOUNT_AUTH_REQUIRED: "Sign in to Amble on this device to wake the computer.",
  WAKE_PERMISSION_DENIED: "Wake isn't set up. Open Wake setup to get started.",
  WAKE_UNAVAILABLE: "Wake is unavailable. Try again shortly or check Wake setup.",
  WAKE_SEND_FAILED: "Couldn't send the wake request. Check your network and try again.",
};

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
  /** Local restoration shares the send deadline and duplicate suppression. */
  readonly prepare?: (signal: AbortSignal) => Promise<void>;
  readonly now?: () => number;
  readonly cooldownMs?: number;
  readonly timeoutMs?: number;
}

export function createHostWakeTrigger(deps: HostWakeTriggerDependencies) {
  const now = deps.now ?? Date.now;
  const cooldownMs = deps.cooldownMs ?? 2000;
  const timeoutMs = deps.timeoutMs ?? 5000;
  let state: HostWakeStatus = { status: "idle" };
  let lastAttemptAt = Number.NEGATIVE_INFINITY;
  let active: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (next: HostWakeStatus): HostWakeStatus => {
    state = next;
    for (const listener of listeners) listener();
    return next;
  };
  const denied = (code: HostWakeDenialCode): HostWakeStatus =>
    set({ status: "denied", code, message: hostWakeDenialMessage(code) });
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
    async wake(): Promise<HostWakeStatus> {
      if (state.status === "waking") return state;
      const controller = new AbortController();
      active = controller;
      set({ status: "waking" });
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
          const count = await deps.sender.send(targets, controller.signal);
          return { kind: "result" as const, count };
        })();
        const outcome = await Promise.race([attempt, deadline]);
        if (active !== controller) return state;
        if (outcome.kind === "timeout" || !(outcome.count > 0)) {
          return denied("WAKE_SEND_FAILED");
        }
        return set({ status: "sent", count: outcome.count });
      } catch (error) {
        if (active !== controller) return state;
        if (error instanceof HostWakeError && isHostWakeDenialCode(error.code)) {
          return denied(error.code);
        }
        return denied("WAKE_SEND_FAILED");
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
