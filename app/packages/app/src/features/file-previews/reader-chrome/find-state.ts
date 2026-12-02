import { retainOrdinal, stepMatch, type FindMatch } from "./find-model";

/** Search progress for the current source and query. */
export type FindScanState =
  | { status: "idle" }
  | { status: "scanning"; scanned: number; total: number }
  | { status: "failed" }
  | {
      status: "done";
      matches: FindMatch[];
      limited: boolean;
      /** A very long block was searched only in part. */
      truncated: boolean;
    };

export interface FindState {
  open: boolean;
  query: string;
  scan: FindScanState;
  /** Selected match ordinal, or -1. Kept across close/hide/restart for an unchanged result key. */
  current: number;
  /** Source identity + query of the last finished scan; decides whether `current` still applies. */
  resultKey: string | null;
}

export type FindAction =
  | { type: "open" }
  | { type: "close" }
  | { type: "set-query"; query: string }
  | { type: "scan-start"; total: number }
  | { type: "scan-progress"; scanned: number; total: number }
  | {
      type: "scan-done";
      key: string;
      matches: FindMatch[];
      limited: boolean;
      truncated: boolean;
    }
  | { type: "scan-failed" }
  /** Drop results (hidden, closed, empty query) but keep the selected ordinal. */
  | { type: "scan-clear" }
  | { type: "step"; direction: 1 | -1 };

export const INITIAL_FIND_STATE: FindState = {
  open: false,
  query: "",
  scan: { status: "idle" },
  current: -1,
  resultKey: null,
};

export function findKey(sourceKey: string | number, query: string): string {
  return `${sourceKey}\u0000${query}`;
}

export function findReducer(state: FindState, action: FindAction): FindState {
  switch (action.type) {
    case "open":
      return state.open ? state : { ...state, open: true };
    case "close":
      return state.open ? { ...state, open: false } : state;
    case "set-query":
      if (action.query === state.query) return state;
      // A different query is a different result list: the old ordinal means nothing.
      return {
        ...state,
        query: action.query,
        current: -1,
        resultKey: null,
        scan: { status: "idle" },
      };
    case "scan-start":
      return { ...state, scan: { status: "scanning", scanned: 0, total: action.total } };
    case "scan-progress":
      return state.scan.status === "scanning"
        ? { ...state, scan: { status: "scanning", scanned: action.scanned, total: action.total } }
        : state;
    case "scan-done": {
      const total = action.matches.length;
      let current = -1;
      if (state.resultKey === action.key) current = retainOrdinal(state.current, total);
      else if (total > 0) current = 0;
      return {
        ...state,
        current,
        resultKey: action.key,
        scan: {
          status: "done",
          matches: action.matches,
          limited: action.limited,
          truncated: action.truncated,
        },
      };
    }
    case "scan-failed":
      return { ...state, scan: { status: "failed" } };
    case "scan-clear":
      return state.scan.status === "idle" ? state : { ...state, scan: { status: "idle" } };
    case "step": {
      const total = state.scan.status === "done" ? state.scan.matches.length : 0;
      const current = stepMatch(state.current, total, action.direction);
      return current === state.current ? state : { ...state, current };
    }
  }
}

export interface FindView {
  matches: FindMatch[];
  /** Selected ordinal within `matches`, or -1 while results are absent. */
  current: number;
  currentMatch: FindMatch | null;
  total: number;
  limited: boolean;
  truncated: boolean;
  scanning: boolean;
  failed: boolean;
  progress: { scanned: number; total: number } | null;
}

const NO_MATCHES: FindMatch[] = [];

/** What the UI shows. Marks and counts exist only while a finished scan is held. */
export function findView(
  state: FindState,
  scope?: { key: string | null; startedKey: string | null; total: number },
): FindView {
  let scan: FindScanState = state.scan;
  if (scope?.key === null) scan = { status: "idle" };
  else if (
    scope &&
    (scope.key !== scope.startedKey || (scan.status === "done" && state.resultKey !== scope.key))
  )
    scan = { status: "scanning", scanned: 0, total: scope.total };
  const matches = scan.status === "done" ? scan.matches : NO_MATCHES;
  const current = scan.status === "done" && state.current < matches.length ? state.current : -1;
  return {
    matches,
    current,
    currentMatch: current >= 0 ? matches[current] : null,
    total: matches.length,
    limited: scan.status === "done" && scan.limited,
    truncated: scan.status === "done" && scan.truncated,
    scanning: scan.status === "scanning",
    failed: scan.status === "failed",
    progress: scan.status === "scanning" ? { scanned: scan.scanned, total: scan.total } : null,
  };
}
