import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { sharedFileGitStatusFeed, type FileGitFeedState } from "./feed";
import { projectFileGitStatus } from "./project";

const emptyFeed: FileGitFeedState = { phase: "loading", snapshot: null };
const noop = () => {};
export type FileGitStatusPhase =
  | "loading"
  | "ready"
  | "limited"
  | "not-git"
  | "unsupported"
  | "offline"
  | "stale"
  | "unavailable"
  | "denied"
  | "inactive";

export function useFileGitStatus(input: {
  serverId: string;
  workspaceId?: string | null;
  cwd: string;
}) {
  const { serverId, workspaceId, cwd } = input;
  const active = useRetainedPanelActive();
  const runtime = useHostRuntimeSnapshot(serverId);
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const supported = info?.features?.checkoutFileStatus === true;
  // Capability alone grants no source access, including on app-only connections.
  const authorized = info?.permissions?.includes("workspace.read") === true;
  const connected = runtime?.connectionStatus === "online";
  const authority = JSON.stringify(info?.permissions?.slice().sort() ?? null);
  const client = runtime?.client ?? null;
  const key = JSON.stringify([
    serverId,
    workspaceId ?? null,
    cwd,
    runtime?.clientGeneration,
    runtime?.connectionEpoch,
    authority,
  ]);
  const feed = useMemo(
    () =>
      client && supported && authorized && cwd ? sharedFileGitStatusFeed(client, key, cwd) : null,
    [client, supported, authorized, cwd, key],
  );
  const enabled = Boolean(active && connected && feed);
  const subscribe = useCallback(
    (notify: () => void) => (enabled && feed ? feed.subscribe(notify) : noop),
    [enabled, feed],
  );
  const snapshot = useCallback(() => feed?.getSnapshot() ?? emptyFeed, [feed]);
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const phase: FileGitStatusPhase = !authorized
    ? "denied"
    : !supported
      ? "unsupported"
      : !active
        ? "inactive"
        : !connected
          ? state.snapshot
            ? "stale"
            : "offline"
          : state.phase === "denied"
            ? "denied"
            : state.phase === "unavailable"
              ? state.snapshot
                ? "stale"
                : "unavailable"
              : state.phase === "loading"
                ? state.snapshot
                  ? "stale"
                  : "loading"
                : (state.snapshot?.state ?? "loading");
  const visibleSnapshot = authorized && supported && phase !== "denied" ? state.snapshot : null;
  const projection = useMemo(() => projectFileGitStatus(visibleSnapshot), [visibleSnapshot]);
  const refresh = useCallback(() => {
    if (enabled) feed?.refresh();
  }, [enabled, feed]);
  return { phase, projection, snapshot: visibleSnapshot, refresh, stale: phase === "stale" };
}
