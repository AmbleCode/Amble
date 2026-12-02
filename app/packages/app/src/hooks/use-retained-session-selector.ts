import { useRef } from "react";
import { useStoreWithEqualityFn } from "zustand/traditional";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useSessionStore } from "@/stores/session-store";

type SessionSnapshot = ReturnType<typeof useSessionStore.getState>;

/** Freeze presentation inputs at the subscription boundary, keeping native views mounted. */
export function useRetainedSessionSelector<T>(
  scopeKey: string,
  selector: (state: SessionSnapshot) => T,
  equality: (left: T, right: T) => boolean = Object.is,
): T {
  const active = useRetainedPanelActive();
  const retained = useRef<{ scopeKey: string; value: T } | null>(null);
  return useStoreWithEqualityFn(
    useSessionStore,
    (state) => {
      if (!active && retained.current?.scopeKey === scopeKey) return retained.current.value;
      const value = selector(state);
      retained.current = { scopeKey, value };
      return value;
    },
    equality,
  );
}
