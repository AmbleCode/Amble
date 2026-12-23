import type {
  HostWakeDenialCode,
  HostWakeStatus,
} from "@/features/host-presence/host-wake/trigger";

/**
 * Wake, then wait for the computer to connect. This only orders the existing host-wake
 * trigger and the existing connection observer: it sends nothing itself, opens no new
 * network path and asks for no new permission. What happens after the computer connects
 * (choosing a screen, consent, control) is unchanged.
 */
export type WakeConnectPhase =
  | { readonly kind: "idle" }
  | { readonly kind: "waking" }
  | { readonly kind: "waiting" }
  | { readonly kind: "connected" }
  | { readonly kind: "timed-out" }
  | { readonly kind: "denied"; readonly code: HostWakeDenialCode };

/** A sleeping computer needs time to boot and rejoin the network; stop waiting after this. */
export const WAKE_CONNECT_WAIT_MS = 90_000;
/** How often the connection observer is read while waiting. */
export const WAKE_CONNECT_POLL_MS = 1_000;

export interface WakeConnectDependencies {
  /** The existing host-wake trigger's `wake`, bound to the observed connection. */
  readonly wake: () => Promise<HostWakeStatus>;
  readonly isConnected: () => boolean;
  readonly onPhase: (phase: WakeConnectPhase) => void;
  readonly signal?: AbortSignal;
  readonly waitMs?: number;
  readonly pollMs?: number;
  /** Injected so tests do not wait in real time. */
  readonly sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs one wake-and-connect attempt and reports each phase. Resolves with the last phase. */
export async function runWakeAndConnect(deps: WakeConnectDependencies): Promise<WakeConnectPhase> {
  const sleep = deps.sleep ?? realSleep;
  const waitMs = deps.waitMs ?? WAKE_CONNECT_WAIT_MS;
  const pollMs = Math.max(1, deps.pollMs ?? WAKE_CONNECT_POLL_MS);
  const finish = (phase: WakeConnectPhase): WakeConnectPhase => {
    if (!deps.signal?.aborted) deps.onPhase(phase);
    return phase;
  };
  if (deps.isConnected()) return finish({ kind: "connected" });
  deps.onPhase({ kind: "waking" });
  let status: HostWakeStatus;
  try {
    status = await deps.wake();
  } catch {
    return finish({ kind: "denied", code: "WAKE_SEND_FAILED" });
  }
  if (deps.signal?.aborted) return { kind: "idle" };
  if (status.status === "denied") return finish({ kind: "denied", code: status.code });
  if (status.status === "idle") return finish({ kind: "idle" });
  // "sent" and "no-response" both mean the packets went out; only a connection proves it worked.
  deps.onPhase({ kind: "waiting" });
  for (let waited = 0; waited <= waitMs; waited += pollMs) {
    if (deps.signal?.aborted) return { kind: "idle" };
    if (deps.isConnected()) return finish({ kind: "connected" });
    await sleep(pollMs);
  }
  return finish({ kind: "timed-out" });
}
