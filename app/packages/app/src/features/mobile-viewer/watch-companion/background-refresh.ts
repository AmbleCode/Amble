/** Native replies must go back within 20 seconds; this leaves room to build and send one. */
export const WATCH_REFRESH_DEADLINE_MS = 12_000;
/** Once one computer is current, how long to wait for the others. */
export const WATCH_REFRESH_PARTIAL_MS = 4_000;
/** How long the agent list stays subscribed after answering, so late changes still publish. */
export const WATCH_REFRESH_HOLD_MS = 8_000;
const POLL_MS = 250;

export interface WatchRefreshPorts {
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
 * Brings saved computers up to date when the watch asks while Amble is not in front.
 * Resolves true when at least one computer has a current list. Concurrent asks share one run.
 */
export function createWatchBackgroundRefresh(ports: WatchRefreshPorts) {
  let pending: Promise<boolean> | null = null;

  async function run(): Promise<boolean> {
    const serverIds = ports.serverIds();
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

  return function prepare(): Promise<boolean> {
    pending ??= run().finally(() => {
      pending = null;
    });
    return pending;
  };
}
