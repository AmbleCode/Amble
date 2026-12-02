/** Nearby routes get this long on their own before the relay handshake starts beside them. */
export const RELAY_HEAD_START_MS = 1500;
/** How long an open relay still waits for a nearby route before it is used. */
export const DIRECT_PREFERENCE_MS = 2000;

export interface RouteRace<T> {
  /** The nearby routes; null when none answered. A rejection ends the whole selection. */
  direct: (signal: AbortSignal) => Promise<T | null>;
  relay: (signal: AbortSignal) => Promise<T>;
  signal?: AbortSignal;
  headStartMs: number;
  graceMs: number;
}

/**
 * Race the nearby routes against the relay, preferring nearby, so stale nearby addresses
 * cannot use up the caller's connection deadline before the relay is tried. Nothing here
 * sends a credential: the caller admits only on the one channel returned, and every other
 * channel is closed.
 */
export function preferDirectRoute<T extends { channel: { close(): void } }>(
  race: RouteRace<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const direct = new AbortController();
    const relay = new AbortController();
    let settled = false;
    let directDone = false;
    let relayStarted = false;
    let open: T | undefined;
    let relayFailure: { error: unknown } | undefined;
    let headStart: ReturnType<typeof setTimeout> | undefined;
    let grace: ReturnType<typeof setTimeout> | undefined;

    const finish = (outcome: { winner: T } | { error: unknown }) => {
      if (settled) return;
      settled = true;
      clearTimeout(headStart);
      clearTimeout(grace);
      race.signal?.removeEventListener("abort", cancel);
      const winner = "winner" in outcome ? outcome.winner : undefined;
      if (winner && winner === open) {
        // The chosen relay still ends with its caller.
        race.signal?.addEventListener("abort", () => relay.abort(), { once: true });
      } else {
        open?.channel.close();
        relay.abort();
      }
      if (!directDone) direct.abort();
      if ("winner" in outcome) resolve(outcome.winner);
      else reject(outcome.error);
    };
    const cancel = () => finish({ error: new Error("OWNER_CONNECTION_CLOSED") });

    const startRelay = () => {
      if (settled || relayStarted) return;
      relayStarted = true;
      clearTimeout(headStart);
      void race.relay(relay.signal).then(
        (value) => {
          if (settled) return value.channel.close();
          open = value;
          if (directDone || race.graceMs <= 0) return finish({ winner: value });
          grace = setTimeout(() => finish({ winner: value }), race.graceMs);
          return undefined;
        },
        (error: unknown) => {
          relayFailure = { error };
          if (directDone) finish({ error });
        },
      );
    };

    if (race.signal?.aborted) return cancel();
    race.signal?.addEventListener("abort", cancel, { once: true });
    headStart = setTimeout(startRelay, race.headStartMs);
    void race.direct(direct.signal).then(
      (value) => {
        directDone = true;
        if (settled) return value?.channel.close();
        if (value) return finish({ winner: value });
        if (open) return finish({ winner: open });
        if (relayFailure) return finish(relayFailure);
        return startRelay();
      },
      (error: unknown) => {
        directDone = true;
        finish({ error });
      },
    );
    return undefined;
  });
}
