import { HostWakeError, validWakeTargets, type WakeTarget } from "./contract";

/**
 * Narrow send port. The trigger owns authorization and bounds; a sender only
 * transmits the cached targets and reports how many were sent. A sender that
 * cannot run at all (no native module, no desktop bridge, a plain browser)
 * rejects with a typed `WAKE_UNAVAILABLE`.
 */
export interface WakeSender {
  send(targets: readonly WakeTarget[], signal: AbortSignal): Promise<number>;
}

/**
 * The subnet-independent global broadcast address. The native module only
 * accepts private/link-local destinations, so only the Electron desktop bridge
 * path may add this; it is never sent through `AmbleWake`.
 */
export const GLOBAL_WAKE_BROADCAST = "255.255.255.255";

export function unavailable(): HostWakeError {
  return new HostWakeError("WAKE_UNAVAILABLE", "Local wake is unavailable on this client.");
}

/** A client that cannot broadcast UDP (plain browser, SSR, unknown platform). */
export function createUnavailableWakeSender(): WakeSender {
  return {
    async send(): Promise<number> {
      throw unavailable();
    },
  };
}

export function sendFailed(): HostWakeError {
  return new HostWakeError("WAKE_SEND_FAILED", "The wake packet could not be sent.");
}

/** Reject if the whole attempt was aborted before or between sends. */
export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw sendFailed();
}

export { validWakeTargets };
