import { useCallback, useEffect, useRef } from "react";
import { DEFAULT_PAGE_ZOOM, pageZoomKey, type PageZoomAction } from "../page-zoom/model";
import { usePageZoomStore } from "../page-zoom/store";

interface ZoomableGuest {
  setZoomFactor?: (factor: number) => void;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

// Guests this window has zoomed, so going back to 100% is applied to them and
// an untouched page keeps following the app's own interface size.
const zoomedGuests = new WeakSet<ZoomableGuest>();

function applyZoom(guest: ZoomableGuest, percent: number): void {
  if (percent === DEFAULT_PAGE_ZOOM && !zoomedGuests.has(guest)) return;
  try {
    guest.setZoomFactor?.(percent / 100);
    if (percent === DEFAULT_PAGE_ZOOM) zoomedGuests.delete(guest);
    else zoomedGuests.add(guest);
  } catch {
    // The page is not attached yet; dom-ready applies it.
  }
}

export function usePageZoom(input: {
  guestRef: { readonly current: ZoomableGuest | null };
  guestReadyRevision: number;
  presented: boolean;
  url: string;
  profileId?: string;
  profilePartition?: string;
}) {
  const { guestRef, guestReadyRevision, presented, url, profileId, profilePartition } = input;
  const key = pageZoomKey({ url, profileId, profilePartition });
  const percent = usePageZoomStore((state) =>
    key ? (state.bySite[key] ?? DEFAULT_PAGE_ZOOM) : DEFAULT_PAGE_ZOOM,
  );
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    const guest = guestRef.current;
    if (!guest || !presented) return;
    const apply = () => applyZoom(guest, percent);
    apply();
    // Changing the app's interface size resizes this window and overwrites the guest's zoom.
    guest.addEventListener("dom-ready", apply);
    window.addEventListener("resize", apply);
    return () => {
      guest.removeEventListener("dom-ready", apply);
      window.removeEventListener("resize", apply);
    };
  }, [guestRef, guestReadyRevision, presented, percent, key]);

  const change = useCallback((action: PageZoomAction) => {
    if (keyRef.current) usePageZoomStore.getState().change(keyRef.current, action);
  }, []);

  return { percent, change };
}
