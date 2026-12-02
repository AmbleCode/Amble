import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { clampFindLimit, normalizeFindQuery, scanSource, type FindSource } from "./find-model";
import { findKey, findReducer, findView, INITIAL_FIND_STATE } from "./find-state";
import { foldQuery } from "./text-fold";

export interface ReaderFindOptions {
  /** Must be stable (memoized) for a given document; a new identity restarts the scan. */
  source: FindSource | null;
  /** False while the reader is hidden: scans stop and results clear, query and ordinal stay. */
  enabled?: boolean;
  limit?: number;
}

const PROGRESS_INTERVAL_MS = 100;

/** A counter that advances when `source` changes identity; lets results be keyed to a document. */
function useSourceKey(source: FindSource | null): number {
  const ref = useRef<{ source: FindSource | null; key: number }>({ source, key: 0 });
  if (ref.current.source !== source) ref.current = { source, key: ref.current.key + 1 };
  return ref.current.key;
}

/**
 * Find state for one reader. Results always belong to the current source and query: an
 * older scan is aborted before its result can land. Closing find or hiding the reader
 * clears the marks and keeps the query and the selected match; the selection is restored
 * (clamped) when the same source and query finish scanning again. A failed read shows a
 * distinct failed state with `retry`, never "no matches".
 */
export function useReaderFind({ source, enabled = true, limit }: ReaderFindOptions) {
  const [state, dispatch] = useReducer(findReducer, INITIAL_FIND_STATE);
  const [retryToken, setRetryToken] = useState(0);
  const sourceKey = useSourceKey(source);
  const startedKey = useRef<string | null>(null);
  const cap = clampFindLimit(limit);
  const searching =
    enabled && state.open && source !== null && foldQuery(normalizeFindQuery(state.query)) !== "";

  useEffect(() => {
    if (!searching || !source) {
      startedKey.current = null;
      dispatch({ type: "scan-clear" });
      return;
    }
    const controller = new AbortController();
    const key = findKey(sourceKey, state.query);
    startedKey.current = key;
    let lastProgress = 0;
    dispatch({ type: "scan-start", total: source.count });
    scanSource(source, state.query, {
      limit: cap,
      signal: controller.signal,
      onProgress: (scanned, total) => {
        const now = Date.now();
        if (now - lastProgress < PROGRESS_INTERVAL_MS || controller.signal.aborted) return;
        lastProgress = now;
        dispatch({ type: "scan-progress", scanned, total });
      },
    }).then(
      (scan) => {
        if (!controller.signal.aborted)
          dispatch({
            type: "scan-done",
            key,
            matches: scan.matches,
            limited: scan.limited,
            truncated: scan.truncated,
          });
        return undefined;
      },
      () => {
        if (!controller.signal.aborted) dispatch({ type: "scan-failed" });
        return undefined;
      },
    );
    return () => controller.abort();
    // `state.query` is read when the scan starts; the effect re-runs when it changes.
  }, [searching, source, sourceKey, state.query, cap, retryToken]);

  const wantedKey = searching ? findKey(sourceKey, state.query) : null;
  const sourceCount = source?.count ?? 0;
  const view = useMemo(
    () => findView(state, { key: wantedKey, startedKey: startedKey.current, total: sourceCount }),
    [state, wantedKey, sourceCount],
  );
  const setQuery = useCallback(
    (query: string) => dispatch({ type: "set-query", query: normalizeFindQuery(query) }),
    [],
  );
  const openFind = useCallback(() => dispatch({ type: "open" }), []);
  const closeFind = useCallback(() => dispatch({ type: "close" }), []);
  const next = useCallback(() => dispatch({ type: "step", direction: 1 }), []);
  const previous = useCallback(() => dispatch({ type: "step", direction: -1 }), []);
  const retry = useCallback(() => setRetryToken((token) => token + 1), []);

  return {
    open: state.open,
    query: state.query,
    ...view,
    openFind,
    closeFind,
    setQuery,
    next,
    previous,
    retry,
  };
}
