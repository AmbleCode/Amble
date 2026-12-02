import { useCallback, useEffect, useRef, useState } from "react";
import type {
  SongRunAuditAnswerFilters,
  SongRunAuditEntry as BotsRunAuditEntry,
  SongRunAuditRequest,
  SongRunAuditResult,
} from "@getpaseo/protocol/song-run-audit";
import { appendEntries, classifyAuditError, type RunAuditReadError } from "./model";

export interface RunAuditClient {
  songRunAudit(request: SongRunAuditRequest): Promise<SongRunAuditResult>;
}

interface State {
  status: "loading" | "ready" | RunAuditReadError;
  entries: BotsRunAuditEntry[];
  next: number | null;
}

const PAGE = 50;

/** `filters` must keep its identity while unchanged: a new one reloads the rows. */
export function useRunAudit(client: RunAuditClient, filters: SongRunAuditAnswerFilters) {
  const [state, setState] = useState<State>({ status: "loading", entries: [], next: null });
  const [moreFailed, setMoreFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // A response only applies while it belongs to the newest filter or reload.
  const generation = useRef(0);
  const query = useCallback(
    (beforeSeq?: number): SongRunAuditRequest => ({
      action: "query",
      query: {
        limit: PAGE,
        ...filters,
        ...(beforeSeq === undefined ? {} : { beforeSeq }),
      },
    }),
    [filters],
  );

  const load = useCallback(() => {
    const mine = ++generation.current;
    setMoreFailed(false);
    setLoadingMore(false);
    setState({ status: "loading", entries: [], next: null });
    void (async () => {
      try {
        const result = await client.songRunAudit(query());
        if (mine !== generation.current) return;
        if (result.type !== "entries") {
          setState({ status: "unavailable", entries: [], next: null });
          return;
        }
        setState({ status: "ready", entries: result.entries, next: result.nextBeforeSeq });
      } catch (error) {
        if (mine !== generation.current) return;
        setState({ status: classifyAuditError(error), entries: [], next: null });
      }
    })();
  }, [client, query]);

  useEffect(() => {
    load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const loadMore = useCallback(() => {
    if (state.status !== "ready" || state.next === null || loadingMore) return;
    const mine = generation.current;
    setLoadingMore(true);
    setMoreFailed(false);
    void (async () => {
      try {
        const result = await client.songRunAudit(query(state.next ?? undefined));
        if (mine !== generation.current) return;
        setLoadingMore(false);
        if (result.type !== "entries") {
          setMoreFailed(true);
          return;
        }
        setState((current) => ({
          status: "ready",
          entries: appendEntries(current.entries, result.entries),
          next: result.nextBeforeSeq,
        }));
      } catch {
        if (mine !== generation.current) return;
        setLoadingMore(false);
        setMoreFailed(true);
      }
    })();
  }, [client, state, loadingMore, query]);

  return { ...state, loadingMore, moreFailed, reload: load, loadMore };
}
