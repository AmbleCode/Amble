import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BotMemorySourceRequest,
  BotMemorySourceResult,
  BotMemorySourceView,
} from "@getpaseo/protocol/bot-memory-source";
import type {
  BotConnectionCatalog,
  BotConnectionMonitorOperation,
  BotConnectionsRequest,
  BotConnectionsResult,
} from "@getpaseo/protocol/bot-connections";
import { saveFailure, type MemorySourceSaveFailure } from "./model";

export interface BotAppMemoryTarget {
  serverId: string;
  agentId: string;
  workspaceId: string;
  dotId: string;
}

export interface BotAppMemoryPorts {
  supports(serverId: string): boolean;
  request(serverId: string, request: BotMemorySourceRequest): Promise<BotMemorySourceResult>;
  /** The existing connections owner, which reviews and seals the exact operation. */
  connections(serverId: string, request: BotConnectionsRequest): Promise<BotConnectionsResult>;
}

type Loaded =
  | { status: "loading" | "failed" }
  | { status: "ready"; source: BotMemorySourceView | null };

/**
 * One Bot conversation's app memory. The caller keys the component by target, so a late answer
 * only ever reaches the instance that asked.
 */
export function useBotAppMemory(
  target: BotAppMemoryTarget,
  ports: BotAppMemoryPorts,
  active: boolean,
) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MemorySourceSaveFailure | "actionFailed" | null>(null);
  const latest = useRef(ports);
  latest.current = ports;
  const generation = useRef(0);
  const working = useRef(false);
  const { serverId, agentId, workspaceId, dotId } = target;

  const load = useCallback(() => {
    const mine = ++generation.current;
    setLoaded({ status: "loading" });
    void (async () => {
      try {
        const result = await latest.current.request(serverId, { action: "get", agentId });
        if (mine === generation.current) setLoaded({ status: "ready", source: result.source });
      } catch {
        if (mine === generation.current) setLoaded({ status: "failed" });
      }
    })();
  }, [serverId, agentId]);

  useEffect(() => {
    if (!active) return;
    load();
    return () => {
      generation.current += 1;
    };
  }, [active, load]);

  /** One change at a time; a failure keeps what is shown. */
  const change = useCallback(
    async (
      work: () => Promise<BotMemorySourceResult>,
      failed: (error: unknown) => MemorySourceSaveFailure | "actionFailed",
    ): Promise<boolean> => {
      if (working.current) return false;
      working.current = true;
      const mine = ++generation.current;
      setBusy(true);
      setProblem(null);
      try {
        const result = await work();
        if (mine === generation.current) setLoaded({ status: "ready", source: result.source });
        return true;
      } catch (error) {
        if (mine === generation.current) setProblem(failed(error));
        return false;
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [],
  );

  const save = useCallback(
    (catalog: BotConnectionCatalog, operation: BotConnectionMonitorOperation, expiresAt: number) =>
      change(async () => {
        const reviewed = await latest.current.connections(serverId, {
          action: "capture_monitor_source",
          target: { agentId, workspaceId, dotId },
          serverName: catalog.serverName,
          operation,
          expectedCatalogRevision: catalog.revision,
          expectedConfigRevision: catalog.configRevision,
          expiresAt,
        });
        const source = reviewed.type === "monitor-source" ? reviewed.source : null;
        // Save only what was asked for, for this Bot.
        if (
          !source ||
          source.target.agentId !== agentId ||
          source.serverName !== catalog.serverName ||
          source.operation.kind !== operation.kind
        )
          throw new Error("SONG_MEMORY_SOURCE_NOT_ELIGIBLE");
        return latest.current.request(serverId, { action: "set", agentId, source });
      }, saveFailure),
    [change, serverId, agentId, workspaceId, dotId],
  );

  const readNow = useCallback(
    () =>
      change(
        () => latest.current.request(serverId, { action: "read_now", agentId }),
        () => "actionFailed",
      ),
    [change, serverId, agentId],
  );

  const remove = useCallback(
    () =>
      change(
        () => latest.current.request(serverId, { action: "remove", agentId }),
        () => "actionFailed",
      ),
    [change, serverId, agentId],
  );

  return { loaded, busy, problem, reload: load, save, readNow, remove };
}
