import { useEffect, useRef, type RefObject } from "react";

/**
 * Tracks whether the owning component is mounted. The setup restores `true` so a
 * React StrictMode setup→cleanup→setup cycle does not leave the guard stuck on
 * false (which would silently disable queued reveals after the first remount).
 */
export function useMountedRef(): RefObject<boolean> {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
