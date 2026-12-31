// Find in one page is adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous
// Research): apps/desktop/src/lib/find-in-guest.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PaneFindHandle } from "@/pane-find";

interface SearchableGuest {
  findInPage?: (text: string, options: { findNext: boolean; forward: boolean }) => number;
  stopFindInPage?: (action: "clearSelection" | "keepSelection") => void;
  blur?: () => void;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
  removeEventListener: (type: string, listener: (event: Event) => void) => void;
}

interface FoundInPageEvent extends Event {
  result?: {
    activeMatchOrdinal?: number;
    finalUpdate?: boolean;
    matches?: number;
    requestId?: number;
  };
}

const NO_MATCHES = { active: 0, count: 0, answered: false };

export function useFindInPage(input: {
  guestRef: { readonly current: SearchableGuest | null };
  guestReadyRevision: number;
  presented: boolean;
}) {
  const { guestRef, guestReadyRevision, presented } = input;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState(NO_MATCHES);
  const queryRef = useRef(query);
  queryRef.current = query;
  const requestRef = useRef(0);
  const widgetRef = useRef<PaneFindHandle>(null);

  const search = useCallback(
    (text: string, options: { findNext: boolean; forward: boolean }) => {
      const guest = guestRef.current;
      try {
        if (!text) {
          guest?.stopFindInPage?.("clearSelection");
          setResult(NO_MATCHES);
          return;
        }
        requestRef.current = guest?.findInPage?.(text, options) ?? 0;
      } catch {
        // Electron refuses these calls while a guest is being torn down.
        setOpen(false);
      }
    },
    [guestRef],
  );

  const close = useCallback(() => {
    setOpen(false);
    setResult(NO_MATCHES);
    try {
      // Leaves the match selected, so the reader keeps their place.
      guestRef.current?.stopFindInPage?.("keepSelection");
    } catch {
      // The page is gone, and its highlights with it.
    }
  }, [guestRef]);

  const openFind = useCallback(() => {
    guestRef.current?.blur?.();
    setOpen(true);
    widgetRef.current?.focus();
    // Electron's `findNext: true` starts a new search; false steps the current one.
    if (queryRef.current) search(queryRef.current, { findNext: true, forward: true });
  }, [guestRef, search]);

  const changeQuery = useCallback(
    (next: string) => {
      setQuery(next);
      setResult(NO_MATCHES);
      search(next, { findNext: true, forward: true });
    },
    [search],
  );
  const next = useCallback(
    () => search(queryRef.current, { findNext: false, forward: true }),
    [search],
  );
  const previous = useCallback(
    () => search(queryRef.current, { findNext: false, forward: false }),
    [search],
  );

  useEffect(() => {
    const guest = guestRef.current;
    if (!open || !guest) return;
    const onFound = (event: Event) => {
      const found = (event as FoundInPageEvent).result;
      // Chromium counts in steps; only the last update of the newest search is the answer.
      if (!found?.finalUpdate || found.requestId !== requestRef.current) return;
      setResult({
        active: found.activeMatchOrdinal ?? 0,
        count: found.matches ?? 0,
        answered: true,
      });
    };
    guest.addEventListener("found-in-page", onFound);
    // Another page ends the search, as in a browser.
    guest.addEventListener("did-navigate", close);
    return () => {
      guest.removeEventListener("found-in-page", onFound);
      guest.removeEventListener("did-navigate", close);
    };
  }, [guestRef, guestReadyRevision, open, close]);

  useEffect(() => {
    if (!presented && open) close();
  }, [presented, open, close]);

  return { open, query, result, widgetRef, openFind, close, changeQuery, next, previous };
}
