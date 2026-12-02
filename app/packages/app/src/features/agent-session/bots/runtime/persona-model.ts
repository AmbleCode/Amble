import type { SongRuntimeResult } from "@getpaseo/protocol/song-runtime";
import {
  botsPersonaHostStatus,
  botsPersonaSnapshot,
  type BotsPersonaObservation,
  type BotsPersonaTarget,
} from "./persona-state";

export interface BotsPersonaPorts {
  read(dotId: string, targets: readonly BotsPersonaTarget[]): readonly BotsPersonaObservation[];
  subscribe(listener: () => void): () => void;
  request(hostId: string): Promise<SongRuntimeResult>;
  load?(): Promise<unknown>;
}

/** Read-only observation. The canonical store, voice owner and host remain authoritative. */
export function createBotsPersonaModel(
  dotId: string,
  requestedTargets: readonly BotsPersonaTarget[],
  ports: BotsPersonaPorts,
) {
  const targets = requestedTargets.map((target) => ({ ...target, agentIds: [...target.agentIds] }));
  let observations: readonly BotsPersonaObservation[] = [];
  const results = new Map<
    string,
    { scope: string; result: SongRuntimeResult | null; failed: boolean }
  >();
  let snapshot = botsPersonaSnapshot([]);
  const listeners = new Set<() => void>();
  let active = false;
  let disposed = false;
  let generation = 0;
  let busy = false;
  let stop: (() => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let signature = "";
  const publish = () => {
    snapshot = botsPersonaSnapshot(
      observations.map((host) => {
        const row = results.get(host.hostId);
        return botsPersonaHostStatus(
          host,
          row?.scope === host.scope ? row.result : null,
          row?.scope === host.scope && row.failed,
        );
      }),
    );
    for (const listener of listeners) listener();
  };
  const read = () => {
    observations = ports.read(dotId, targets);
    const next = JSON.stringify(observations);
    if (next === signature) return false;
    signature = next;
    publish();
    return true;
  };
  const current = (token: number, host: BotsPersonaObservation) =>
    active &&
    !disposed &&
    generation === token &&
    ports
      .read(dotId, targets)
      .some(
        (row) =>
          row.hostId === host.hostId &&
          row.scope === host.scope &&
          row.online &&
          row.authorized &&
          row.supported,
      );
  const checkHost = async (host: BotsPersonaObservation, token: number) => {
    if (!host.online || !host.authorized || !host.supported) return;
    try {
      const result = await ports.request(host.hostId);
      if (!current(token, host)) return;
      results.set(host.hostId, { scope: host.scope, result, failed: false });
    } catch {
      if (!current(token, host)) return;
      results.set(host.hostId, { scope: host.scope, result: null, failed: true });
    }
    read();
    publish();
  };
  const refresh = async () => {
    if (!active || disposed || busy) return;
    read();
    busy = true;
    const token = generation;
    try {
      await Promise.all(observations.map((host) => checkHost(host, token)));
    } finally {
      if (generation === token) busy = false;
    }
  };
  const invalidate = () => {
    if (active && read()) void refresh();
  };
  const deactivate = () => {
    active = false;
    generation++;
    busy = false;
    stop?.();
    stop = null;
    if (timer) clearInterval(timer);
    timer = null;
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    invalidate,
    setActive(value: boolean) {
      if (disposed || value === active) return;
      if (!value) {
        deactivate();
        return;
      }
      active = true;
      results.clear();
      signature = "";
      stop = ports.subscribe(invalidate);
      void ports.load?.().then(invalidate, invalidate);
      void refresh();
      timer = setInterval(() => {
        void refresh();
      }, 5000);
    },
    dispose() {
      deactivate();
      disposed = true;
      listeners.clear();
    },
  };
}
export type BotsPersonaModel = ReturnType<typeof createBotsPersonaModel>;
