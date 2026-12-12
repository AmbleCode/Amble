import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useSessionStore } from "@/stores/session-store";
import {
  initialFileSearchSession,
  initialFileSearchState,
  reduceFileSearch,
  searchWorkspaceNamesAndContents,
  type FileSearchState,
} from "../search";

const SEARCH_DEBOUNCE_MS = 250;

export interface WorkspaceFileSearchParams {
  serverId: string;
  workspaceRoot: string;
  enabled: boolean;
}

export interface WorkspaceFileSearch {
  state: FileSearchState;
  isSupported: boolean;
  query: string;
  setQuery: (value: string) => void;
  matchCase: boolean;
  toggleMatchCase: () => void;
  wholeWord: boolean;
  toggleWholeWord: () => void;
  regex: boolean;
  toggleRegex: () => void;
  retry: () => void;
}

/**
 * Drives workspace file search against the daemon. Debounces input, tags every
 * request with a monotonic token, and drops responses from superseded queries
 * so a slow earlier search can never overwrite a newer one.
 */
export function useWorkspaceFileSearch({
  serverId,
  workspaceRoot,
  enabled,
}: WorkspaceFileSearchParams): WorkspaceFileSearch {
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const isSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.filesSearch === true,
  );
  const [session, dispatch] = useReducer(reduceFileSearch, undefined, initialFileSearchSession);
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const request = useMemo(
    () => ({
      client,
      serverId,
      workspaceRoot,
      enabled,
      isSupported,
      query,
      matchCase,
      wholeWord,
      regex,
    }),
    [client, serverId, workspaceRoot, enabled, isSupported, query, matchCase, wholeWord, regex],
  );
  const [resultOwner, setResultOwner] = useState(request);
  const currentRequest = useRef(request);
  // Retire old results and handlers synchronously, before the new debounce runs.
  currentRequest.current = request;
  const tokenRef = useRef(0);

  const runSearch = useCallback(() => {
    const token = tokenRef.current + 1;
    tokenRef.current = token;
    setResultOwner(request);
    const trimmed = query.trim();
    if (!enabled || !isSupported || !client || !workspaceRoot || trimmed.length === 0) {
      dispatch({ type: "reset", token });
      return;
    }
    dispatch({ type: "start", token, query });
    void (async () => {
      try {
        const response = await searchWorkspaceNamesAndContents(client, {
          cwd: workspaceRoot,
          query,
          matchCase,
          wholeWord,
          regex,
        });
        if (currentRequest.current !== request || token !== tokenRef.current) return;
        if (response.unavailableModes?.length === 2) {
          dispatch({ type: "fail", token, message: "FILE_SEARCH_UNAVAILABLE" });
        } else {
          dispatch({ type: "resolve", token, response });
        }
      } catch {
        if (currentRequest.current !== request || token !== tokenRef.current) return;
        dispatch({
          type: "fail",
          token,
          message: "FILE_SEARCH_UNAVAILABLE",
        });
      }
    })();
  }, [client, enabled, isSupported, matchCase, query, regex, request, wholeWord, workspaceRoot]);

  useEffect(() => {
    const handle = setTimeout(runSearch, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(handle);
      ++tokenRef.current;
    };
  }, [runSearch]);

  const toggleMatchCase = useCallback(() => setMatchCase((value) => !value), []);
  const toggleWholeWord = useCallback(() => setWholeWord((value) => !value), []);
  const toggleRegex = useCallback(() => setRegex((value) => !value), []);

  return {
    state:
      resultOwner === request
        ? session.state
        : {
            ...initialFileSearchState,
            status: enabled && isSupported && client && query.trim() ? "loading" : "idle",
            query,
          },
    isSupported,
    query,
    setQuery,
    matchCase,
    toggleMatchCase,
    wholeWord,
    toggleWholeWord,
    regex,
    toggleRegex,
    retry: runSearch,
  };
}
