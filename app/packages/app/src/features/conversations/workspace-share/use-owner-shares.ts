import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { shareErrorCode } from "./model";
import { rememberShares } from "./remembered";

const REFRESH_MS = 30_000;

const listeners = new Map<string, Set<() => void>>();
/** Tells every view of this computer's shares to read them again. */
export function sharesChanged(serverId: string): void {
  for (const listener of listeners.get(serverId) ?? []) listener();
}

/** The Owner's shares on one computer, refreshed while a view needs them. */
export function useOwnerShares(serverId: string, enabled = true) {
  const supported = useHostFeature(serverId, "workspaceShare");
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const [shares, setShares] = useState<WorkspaceShareSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled || !client || !supported) return;
    const mine = ++generation.current;
    try {
      const next = await client.listWorkspaceShares();
      if (generation.current !== mine) return;
      rememberShares(serverId, next);
      setLoaded(true);
      setShares(next);
      setError(null);
    } catch (failure) {
      if (generation.current === mine) setError(shareErrorCode(failure));
    }
    if (generation.current === mine) setNow(Date.now());
  }, [client, enabled, serverId, supported]);

  useEffect(() => {
    generation.current += 1;
    setShares([]);
    setError(null);
    setLoaded(false);
    if (!enabled || !client || !supported) return;
    void refresh();
    const listener = () => void refresh();
    const set = listeners.get(serverId) ?? new Set();
    listeners.set(serverId, set.add(listener));
    const timer = setInterval(listener, REFRESH_MS);
    return () => {
      generation.current += 1;
      clearInterval(timer);
      set.delete(listener);
    };
  }, [client, enabled, refresh, serverId, supported]);

  return { supported, client, shares, loaded, now, error, refresh };
}
