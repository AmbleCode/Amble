/**
 * Client sign-in gate for host wake.
 *
 * Waking is only offered to a client with a cached signed-in account session,
 * taken from the existing account owner (see `signed-in.ts`). The gate is
 * intentionally synchronous at wake time: it reads a cached snapshot and never
 * performs a server round-trip, so a signed-in client can still wake a sleeping
 * or offline host.
 */

export interface WakeAccountSession {
  readonly userId: string;
  readonly generation: number;
}

/** Reads the account owner's current session. Injected; never called at wake time. */
export type WakeAccountReader = () => Promise<WakeAccountSession | null>;

/** Account-owner session freshness check (`isAccountSessionCurrent`). */
export type WakeSessionCurrent = (userId: string, generation: number) => boolean;

export interface WakeAccountGate {
  /** Refresh the cached snapshot from the account owner (while online, on mount). */
  sync(signal?: AbortSignal): Promise<boolean>;
  /** Synchronous cached check the trigger uses. No I/O. */
  signedIn(): boolean;
  /** Current local account identity; never restored from wake storage. */
  currentSession(): WakeAccountSession | null;
  /** Drop the snapshot, e.g. on client sign-out or host removal. */
  clear(): void;
}

export function createWakeAccountGate(options: {
  read: WakeAccountReader;
  isCurrent: WakeSessionCurrent;
}): WakeAccountGate {
  let session: WakeAccountSession | null = null;
  let generation = 0;
  const signedIn = (): boolean =>
    session !== null && options.isCurrent(session.userId, session.generation);
  return {
    async sync(signal?: AbortSignal): Promise<boolean> {
      const requestGeneration = ++generation;
      if (signal?.aborted) {
        if (generation === requestGeneration) session = null;
        return false;
      }
      let next: WakeAccountSession | null = null;
      try {
        next = await options.read();
      } catch {
        next = null;
      }
      if (generation !== requestGeneration) return signedIn();
      if (signal?.aborted) {
        session = null;
        return false;
      }
      session = next;
      return signedIn();
    },
    signedIn,
    currentSession: () => (signedIn() ? session : null),
    clear(): void {
      generation += 1;
      session = null;
    },
  };
}
