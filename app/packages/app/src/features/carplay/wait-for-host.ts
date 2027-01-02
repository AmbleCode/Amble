/** How long a call from the car waits for its computer before saying it is offline. */
export const CARPLAY_CONNECT_WAIT_MS = 20_000;

export interface HostConnections {
  getSnapshot(serverId: string): { connectionStatus: string } | null;
  subscribe(serverId: string, listener: () => void): () => void;
  ensureConnected(serverId: string, options?: { verify?: boolean }): void;
}

/** True once the computer is online; false after the wait. */
export function waitForHost(
  hosts: HostConnections,
  serverId: string,
  timeoutMs: number = CARPLAY_CONNECT_WAIT_MS,
): Promise<boolean> {
  const online = () => hosts.getSnapshot(serverId)?.connectionStatus === "online";
  hosts.ensureConnected(serverId, { verify: true });
  if (online()) return Promise.resolve(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe = () => {};
  const ready = new Promise<boolean>((resolve) => {
    unsubscribe = hosts.subscribe(serverId, () => {
      if (online()) resolve(true);
    });
  });
  const waited = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  return Promise.race([ready, waited]).finally(() => {
    clearTimeout(timer);
    unsubscribe();
  });
}
