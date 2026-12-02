import {
  MAX_WAKE_TARGETS,
  type HostWakeGrantResult,
  type HostWakeHostAccount,
  type WakeTarget,
} from "./contract.js";
import { localWakeTargets } from "./targets.js";

/**
 * Effective wake permission from the live host rule and paired principal role.
 * `RemoteAccess.wakeAllowed` retains legacy flags when no rule is saved;
 * the test-only per-device `HostWakePolicy` also satisfies this port.
 */
export interface HostWakePermission {
  allowed(deviceId: string): boolean;
}

export interface HostWakeDependencies {
  readonly policy: HostWakePermission;
  /** The host's signed-in account authority. A signed-out host issues no grant. */
  readonly hostAccount: HostWakeHostAccount;
  /** Test seam / alternate discovery; defaults to the host's own adapters. */
  readonly discoverTargets?: () => readonly WakeTarget[];
}

/**
 * Host-owned online sync for Wake-on-LAN.
 *
 * The host is asleep when a wake is needed, so it cannot send. This owner only
 * exposes, while the host is online, the caller's own permission and the host's
 * discovered wake adapters (MAC + subnet broadcast) for the client to cache.
 * There is no host-side UDP path: a sleeping machine cannot transmit.
 */
export function createHostWake(deps: HostWakeDependencies) {
  const discover = deps.discoverTargets ?? (() => localWakeTargets());
  const targets = (): WakeTarget[] => discover().slice(0, MAX_WAKE_TARGETS);

  return {
    /**
     * Denies in order: the host is not signed in, this device is not allowed, or
     * the host has no wake-capable adapter. A device never sees another device's
     * permission, and pairing never implies it.
     */
    grant(deviceId: string): HostWakeGrantResult {
      if (!deps.hostAccount.signedIn()) return { ok: false, code: "ACCOUNT_AUTH_REQUIRED" };
      if (!deps.policy.allowed(deviceId)) return { ok: false, code: "WAKE_PERMISSION_DENIED" };
      const granted = targets();
      if (granted.length === 0) return { ok: false, code: "WAKE_UNAVAILABLE" };
      return { ok: true, grant: { allowed: true, targets: granted } };
    },
  };
}

export type HostWake = ReturnType<typeof createHostWake>;
