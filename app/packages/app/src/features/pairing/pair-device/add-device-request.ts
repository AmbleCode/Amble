import { useEffect, useRef } from "react";

/** Lets any "Pair a device" entry open the Add a device sheet owned by the access sections. */
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();

/** Without a serverId, every mounted access section opens its sheet. */
export function requestAddDevice(serverId?: string): void {
  const targets = serverId === undefined ? [...listeners.values()] : [listeners.get(serverId)];
  for (const set of targets) set?.forEach((listener) => listener());
}

export function subscribeAddDeviceRequest(serverId: string, listener: Listener): () => void {
  let set = listeners.get(serverId);
  if (!set) {
    set = new Set();
    listeners.set(serverId, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(serverId);
  };
}

/** Reports when an Add a device sheet that was open has closed (by any route). */
export function useAddSheetClosed(addOpen: boolean, onAddClosed?: () => void): void {
  const wasOpen = useRef(false);
  const latest = useRef(onAddClosed);
  latest.current = onAddClosed;
  useEffect(() => {
    if (wasOpen.current && !addOpen) latest.current?.();
    wasOpen.current = addOpen;
  }, [addOpen]);
}
