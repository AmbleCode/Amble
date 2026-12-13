/** Native replies must go back within 20 seconds; this leaves room to build and send one. */
export const WATCH_REFRESH_DEADLINE_MS = 12_000;
/** Once one computer is current, how long to wait for the others. */
export const WATCH_REFRESH_PARTIAL_MS = 4_000;
/** How long the agent list stays subscribed after answering, so late changes still publish. */
export const WATCH_REFRESH_HOLD_MS = 8_000;
const POLL_MS = 250;

export interface WatchRefreshPorts {
  /** Resolves once the saved computers have been read. */
  loaded?(): Promise<void>;
  serverIds(): string[];
  /** Verifies the connection, reconnecting a socket that died while the app was suspended. */
  connect(serverId: string): Promise<void>;
  /** Asks for the computer's agent list. The returned function releases the request. */
  demand(serverId: string): () => void;
  /** The held agent list belongs to the live connection. */
  current(serverId: string): boolean;
  now(): number;
  wait(ms: number): Promise<void>;
}

/**
 * Keeps a connection that still answers, and reconnects one that does not. Replacing a healthy
 * connection would end a recording and retire the targets the watch is showing.
 */
export function createWatchConnect(ports: {
  /** A round trip over the open connection, or null when none is open. */
  ping(serverId: string): Promise<unknown> | null;
  reconnect(serverId: string): Promise<void>;
}) {
  return async (serverId: string): Promise<void> => {
    const ping = ports.ping(serverId);
    if (ping) {
      try {
        await ping;
        return;
      } catch {
        // The socket died while the app was suspended.
      }
    }
    await ports.reconnect(serverId);
  };
}

/**
 * Brings saved computers up to date when the watch asks while Amble is not in front, either one
 * or all of them. Resolves true when at least one has a current list. Concurrent asks for the
 * same computers share one run.
 */
export function createWatchBackgroundRefresh(ports: WatchRefreshPorts) {
  const pending = new Map<string | undefined, Promise<boolean>>();

  async function run(only: string | undefined): Promise<boolean> {
    // A phone launched by the watch has not read its saved computers yet.
    if (ports.loaded) await Promise.race([ports.loaded(), ports.wait(WATCH_REFRESH_DEADLINE_MS)]);
    const serverIds = ports
      .serverIds()
      .filter((serverId) => only === undefined || serverId === only);
    if (serverIds.length === 0) return false;
    const releases = serverIds.map((serverId) => ports.demand(serverId));
    // A list is trusted only after its connection check finishes: a socket that died during
    // suspension can still report itself online until then.
    const verified = new Set<string>();
    const verify = async (serverId: string) => {
      try {
        await ports.connect(serverId);
      } catch {
        // A failed check has still finished: the list then counts only if it is current.
      }
      verified.add(serverId);
    };
    for (const serverId of serverIds) void verify(serverId);
    const ready = () =>
      serverIds.filter((serverId) => verified.has(serverId) && ports.current(serverId));
    const started = ports.now();
    try {
      while (ports.now() - started < WATCH_REFRESH_DEADLINE_MS) {
        const count = ready().length;
        if (count === serverIds.length) break;
        if (count > 0 && ports.now() - started >= WATCH_REFRESH_PARTIAL_MS) break;
        await ports.wait(POLL_MS);
      }
      return ready().length > 0;
    } finally {
      void ports.wait(WATCH_REFRESH_HOLD_MS).then(() => {
        for (const release of releases) release();
        return undefined;
      });
    }
  }

  return function prepare(serverId?: string): Promise<boolean> {
    let current = pending.get(serverId);
    if (!current) {
      current = run(serverId).finally(() => {
        pending.delete(serverId);
      });
      pending.set(serverId, current);
    }
    return current;
  };
}
