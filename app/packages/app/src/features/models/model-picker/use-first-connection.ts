import { useCallback, useMemo, useRef } from "react";
import { useCreateProviderConnection } from "@/features/connections/direct-provider-connections";
import { hasNoUsableEntry } from "./entries";
import type { ModelPickerPages } from "./use-model-picker-pages";

/**
 * A picker without its own Add connection entry (the compact composer drawer) still offers it
 * while nothing can be picked. With any usable entry the pages are returned unchanged.
 * `bindClose` hands over the picker's close once the caller has built it from these pages.
 */
export function useFirstConnection(
  pages: ModelPickerPages,
  serverId: string | null,
): { pages: ModelPickerPages; bindClose: (close: () => void) => void } {
  const closeRef = useRef<() => void>(() => {});
  const close = useCallback(() => closeRef.current(), []);
  const bindClose = useCallback((next: () => void) => {
    closeRef.current = next;
  }, []);
  const create = useCreateProviderConnection(serverId, close);
  const offered = useMemo(
    () =>
      create && hasNoUsableEntry(pages.entries)
        ? { ...pages, source: { ...pages.source, onCreateConnection: create } }
        : pages,
    [create, pages],
  );
  return { pages: offered, bindClose };
}
