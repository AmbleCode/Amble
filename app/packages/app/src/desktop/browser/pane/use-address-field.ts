// The address field's keyboard behaviour is adapted from Hermes Agent (MIT,
// Copyright (c) 2025 Nous Research): preview-address-field.tsx. What was typed
// is always the first row and the one Enter opens until the arrow keys move.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { NativeSyntheticEvent, TextInputKeyPressEventData } from "react-native";
import { matchRecentPages, openedOrigin, recentPageUrl, type RecentPage } from "../address/recents";
import { resolveTypedAddress, type TypedAddress } from "../address/resolve";
import { useBrowserAddressStore } from "../address/store";

const MAX_SUGGESTIONS = 6;
const NO_PAGES: RecentPage[] = [];

export interface AddressRow {
  url: string;
  title: string;
  detail?: string;
  search: boolean;
}

interface VisitGuest {
  getURL?: () => string;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
  removeEventListener: (type: string, listener: (event: Event) => void) => void;
}

function pageRow(page: RecentPage): AddressRow {
  const address = page.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return page.title
    ? { url: page.url, title: page.title, detail: address, search: false }
    : { url: page.url, title: address, search: false };
}

/** Keeps the pages a person visits in this tab. Private sessions and agent tabs are left out. */
export function useRecordVisits(input: {
  guestRef: { readonly current: VisitGuest | null };
  guestReadyRevision: number;
  profile: string;
  record: boolean;
}) {
  const { guestRef, guestReadyRevision, profile, record } = input;
  useEffect(() => {
    const guest = guestRef.current;
    if (!guest || !record) return;
    const currentUrl = () => recentPageUrl(guest.getURL?.() ?? "");
    const visit = (event: Event) => {
      if ((event as Event & { isMainFrame?: boolean }).isMainFrame === false) return;
      const url = currentUrl();
      if (url) useBrowserAddressStore.getState().recordVisit(profile, url);
    };
    const title = (event: Event) => {
      const url = currentUrl();
      const value = (event as Event & { title?: unknown }).title;
      if (url && typeof value === "string") {
        useBrowserAddressStore.getState().recordTitle(profile, url, value);
      }
    };
    guest.addEventListener("did-navigate", visit);
    guest.addEventListener("did-navigate-in-page", visit);
    guest.addEventListener("page-title-updated", title);
    return () => {
      guest.removeEventListener("did-navigate", visit);
      guest.removeEventListener("did-navigate-in-page", visit);
      guest.removeEventListener("page-title-updated", title);
    };
  }, [guestRef, guestReadyRevision, profile, record]);
}

export function useAddressField(input: {
  profile: string;
  draft: string;
  setDraft: (value: string) => void;
  navigate: (url: string) => void;
  searchLabel: (text: string) => string;
}) {
  const { profile, draft, setDraft, navigate, searchLabel } = input;
  const engine = useBrowserAddressStore((state) => state.searchEngine);
  const pages = useBrowserAddressStore((state) => state.pagesByProfile[profile] ?? NO_PAGES);
  // Only while the person is typing: a page that navigates itself opens no list.
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(0);

  const resolve = useCallback(
    (value: string): TypedAddress | null =>
      resolveTypedAddress(value, engine, (host) => openedOrigin(pages, host)),
    [engine, pages],
  );

  const rows = useMemo<AddressRow[]>(() => {
    const target = typing ? resolve(draft) : null;
    if (!target) return [];
    const matches = matchRecentPages(pages, draft, MAX_SUGGESTIONS + 1, Date.now())
      .filter((page) => page.url !== target.url)
      .slice(0, MAX_SUGGESTIONS)
      .map(pageRow);
    const first = {
      url: target.url,
      title: target.search ? searchLabel(draft.trim()) : target.url,
      search: target.search,
    };
    return [first, ...matches];
  }, [typing, resolve, draft, pages, searchLabel]);

  const close = useCallback(() => {
    setTyping(false);
    setActive(0);
  }, []);

  const change = useCallback(
    (value: string) => {
      setDraft(value);
      setTyping(true);
      setActive(0);
    },
    [setDraft],
  );

  const open = useCallback(
    (url: string) => {
      close();
      navigate(url);
    },
    [close, navigate],
  );

  const submit = useCallback(() => {
    // Text that is neither stays as typed, so the usual error explains it.
    open(rows[active]?.url ?? resolve(draft)?.url ?? draft);
  }, [open, rows, active, resolve, draft]);

  const keyPress = useCallback(
    (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      const { key } = event.nativeEvent;
      if (key === "Escape") {
        close();
        return;
      }
      if ((key !== "ArrowDown" && key !== "ArrowUp") || rows.length < 2) return;
      event.preventDefault();
      setActive((current) => (current + (key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
    },
    [close, rows.length],
  );

  return { rows, active, change, submit, keyPress, open, close };
}
