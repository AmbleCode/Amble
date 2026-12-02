interface OnlineHost {
  serverId: string;
  connectionEpoch: number;
}

/** One restoration per authenticated connection epoch, and one on account change. */
export function createAccountPreviewWatch(sync: (serverId?: string) => Promise<unknown>) {
  let account: string | null = null;
  let closed = false;
  const online = new Map<string, number>();
  const pending = new Set<string>();
  const rerun = new Set<string>();
  function request(serverId?: string) {
    const key = serverId ?? "*";
    if (closed) return;
    if (pending.has(key)) {
      rerun.add(key);
      return;
    }
    pending.add(key);
    void (async () => {
      for (;;) {
        rerun.delete(key);
        try {
          await sync(serverId);
        } catch {
          console.warn("PREVIEW_CONNECTION_FAILED");
        }
        if (closed || !rerun.has(key)) break;
      }
      pending.delete(key);
    })();
  }
  return {
    accountChanged(key: string | null, hosts: readonly OnlineHost[]) {
      if (key === account || closed) return;
      account = key;
      online.clear();
      if (!key) {
        rerun.clear();
        return;
      }
      for (const host of hosts) online.set(host.serverId, host.connectionEpoch);
      request();
    },
    hostsChanged(hosts: readonly OnlineHost[]) {
      if (!account || closed) return;
      const seen = new Set(hosts.map((host) => host.serverId));
      for (const serverId of online.keys()) if (!seen.has(serverId)) online.delete(serverId);
      for (const host of hosts) {
        if (online.get(host.serverId) === host.connectionEpoch) continue;
        online.set(host.serverId, host.connectionEpoch);
        request(host.serverId);
      }
    },
    close() {
      closed = true;
      online.clear();
      rerun.clear();
    },
  };
}
