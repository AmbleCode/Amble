import { DIRECT_INPUT_LEASE_MS, type StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/**
 * Authority gate for input that arrives over the media peer (ADR-0336).
 *
 * Only the daemon decides who may control a session. It confirms that every
 * 250 ms, and each confirmation holds for at most one second from the moment
 * the daemon checked. While one holds, input applies at once. Otherwise input
 * waits, in order, for the next confirmation: a stalled daemon delays typing as
 * it always has, and never loses or blindly applies it. A withdrawal discards
 * what is waiting and releases what the session holds down.
 */

/** Enough for a stall of several seconds; a longer queue is abandoned. */
const MAX_WAITING_EVENTS = 256;
/** Input older than this is stale intent and is not replayed. */
const MAX_WAIT_MS = 10_000;

export interface DirectInputLease {
  /** When the daemon checked the session's authority. */
  issuedAtMs: number;
  /** Zero withdraws authority at once. */
  ttlMs: number;
  allowLockedDesktop?: boolean;
}

export interface DirectInputGate {
  lease(lease: DirectInputLease): void;
  input(event: StreamInputEvent): void;
  /** True while the daemon's latest confirmation still holds. Elevated frames need it too. */
  leased(): boolean;
  dispose(): void;
}

export interface DirectInputGateOptions {
  /** The host's ordinary input path, with every local check it already makes. */
  apply(event: StreamInputEvent, allowLockedDesktop: boolean): void;
  /** Lifts every key and button this session holds down. */
  release(): void;
  nowMs?: () => number;
}

/** A pointer move is replaceable by a later one; presses and keys are not. */
function isMove(event: StreamInputEvent): boolean {
  return event.kind === "pointer" && event.down === undefined;
}

export function createDirectInputGate(options: DirectInputGateOptions): DirectInputGate {
  const now = options.nowMs ?? Date.now;
  let expiresAt = 0;
  let allowLockedDesktop = false;
  let waiting: Array<{ event: StreamInputEvent; since: number }> = [];
  let disposed = false;
  const abandon = () => {
    waiting = [];
    options.release();
  };
  const hold = (event: StreamInputEvent, at: number) => {
    const last = waiting.at(-1);
    if (last && isMove(event) && isMove(last.event)) {
      last.event = event;
      return;
    }
    if (waiting.length >= MAX_WAITING_EVENTS) {
      abandon();
      return;
    }
    waiting.push({ event, since: at });
  };
  return {
    lease: (lease) => {
      if (disposed) return;
      if (lease.ttlMs <= 0) {
        expiresAt = 0;
        abandon();
        return;
      }
      const at = now();
      // Delivery can be late. Authority runs from the daemon's check, never longer.
      expiresAt = Math.min(lease.issuedAtMs, at) + Math.min(lease.ttlMs, DIRECT_INPUT_LEASE_MS);
      allowLockedDesktop = lease.allowLockedDesktop === true;
      if (at >= expiresAt || waiting.length === 0) return;
      if (at - waiting[0]!.since > MAX_WAIT_MS) {
        abandon();
        return;
      }
      const ready = waiting;
      waiting = [];
      for (const { event } of ready) options.apply(event, allowLockedDesktop);
    },
    input: (event) => {
      if (disposed) return;
      // The same bound the daemon applies: only the viewer's normalized coordinates.
      if (event.kind === "pointer" && event.space !== "normalized") return;
      const at = now();
      if (at < expiresAt && waiting.length === 0) {
        options.apply(event, allowLockedDesktop);
        return;
      }
      hold(event, at);
    },
    leased: () => !disposed && now() < expiresAt,
    dispose: () => {
      disposed = true;
      waiting = [];
    },
  };
}
