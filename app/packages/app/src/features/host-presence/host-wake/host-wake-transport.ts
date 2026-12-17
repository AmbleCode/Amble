import { NO_WAKE, type WakeGrant } from "./contract";
import type { HostWakeComposition } from "./wake";
import type { WakeAccountSession } from "./account-gate";

/**
 * Client surface the online sync needs. `DaemonClient.requestHostWakeGrant`
 * satisfies it; tests inject a fake.
 */
export interface HostWakeGrantClient {
  requestHostWakeGrant(): Promise<{
    readonly ok: boolean;
    readonly code: string | null;
    readonly grant: {
      readonly allowed: boolean;
      readonly targets: readonly {
        readonly mac: string;
        readonly broadcast: string;
        readonly address?: string;
      }[];
    } | null;
  }>;
}

export interface HostWakeSync {
  /** Refresh the sign-in snapshot and the cached grant while the host is online. */
  sync(signal?: AbortSignal): Promise<WakeGrant>;
  /** Sign-out or host removal: drop both caches so wake falls back to denials. */
  clear(): void;
}

/**
 * Online sync for the client wake composition.
 *
 * Wake itself never uses the network: the trigger reads the account gate and the
 * cached grant. This owner keeps both fresh: it refreshes the sign-in snapshot
 * from the account owner and, only while signed in, asks the host for the
 * per-device grant and caches its targets. An explicit denial clears the cache.
 * A transport failure keeps the last grant so a host going offline does not
 * erase the very target needed to wake it.
 */
export function createHostWakeSync(input: {
  client: HostWakeGrantClient;
  wake: HostWakeComposition;
  /** Suppresses a stale response after a newer sync or unmount; no cache mutation. */
  isCurrent?: () => boolean;
  /** Called only for a current host reply, including explicit denial. */
  onGrant?: (grant: WakeGrant, session: WakeAccountSession) => void;
}): HostWakeSync {
  const isCurrent = input.isCurrent ?? (() => true);
  return {
    async sync(signal?: AbortSignal): Promise<WakeGrant> {
      const signedIn = await input.wake.account.sync(signal);
      if (!isCurrent()) return input.wake.grants.read();
      if (!signedIn || signal?.aborted) {
        input.wake.grants.clear();
        return input.wake.grants.read();
      }
      const session = input.wake.account.currentSession();
      if (!session) return input.wake.grants.read();
      try {
        const result = await input.client.requestHostWakeGrant();
        if (!isCurrent()) return input.wake.grants.read();
        const current = input.wake.account.currentSession();
        if (
          signal?.aborted ||
          current?.userId !== session.userId ||
          current.generation !== session.generation
        )
          return input.wake.grants.read();
        if (!result.ok || !result.grant) {
          input.wake.grants.clear();
          input.onGrant?.(NO_WAKE, session);
          return NO_WAKE;
        }
        const grant = input.wake.grants.apply(result.grant);
        input.onGrant?.(grant, session);
        return grant;
      } catch {
        if (!isCurrent()) return input.wake.grants.read();
        return input.wake.grants.read();
      }
    },
    clear(): void {
      input.wake.account.clear();
      input.wake.grants.clear();
    },
  };
}
