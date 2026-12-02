import { NO_WAKE, validWakeTargets, type WakeGrant, type WakeTarget } from "./contract";

/**
 * Client cache of the host's wake grant (permission plus the host's discovered
 * adapters). The host issues it during an online sync while both the host and
 * this client are signed in; the client replays it later to wake an offline
 * host. Invalid or non-local targets are dropped, never cached.
 */
export interface WakeGrantCache {
  apply(input: unknown): WakeGrant;
  read(): WakeGrant;
  clear(): void;
  version(): number;
}

function targetsFrom(input: unknown): readonly WakeTarget[] {
  const raw = (input as { targets?: unknown } | null | undefined)?.targets;
  return Array.isArray(raw) ? (raw as readonly WakeTarget[]) : [];
}

export function normalizeWakeGrant(input: unknown): WakeGrant {
  if (!input || typeof input !== "object") return NO_WAKE;
  if ((input as { allowed?: unknown }).allowed !== true) return NO_WAKE;
  return { allowed: true, targets: validWakeTargets(targetsFrom(input)) };
}

export function createWakeGrantCache(): WakeGrantCache {
  let grant: WakeGrant = NO_WAKE;
  let version = 0;
  return {
    apply(input: unknown): WakeGrant {
      version += 1;
      grant = normalizeWakeGrant(input);
      return grant;
    },
    read(): WakeGrant {
      return grant;
    },
    clear(): void {
      version += 1;
      grant = NO_WAKE;
    },
    version: () => version,
  };
}
