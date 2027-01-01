import { useEffect } from "react";
import { AppState } from "react-native";
import { selectActivityItems } from "@/features/navigation/activity/badge-source/index";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildNeedsYouWidgetSnapshot } from "./snapshot";
import {
  clearNeedsYouWidgetSnapshot,
  isNeedsYouWidgetAvailable,
  writeNeedsYouWidgetSnapshot,
} from "./store";

const RECOUNT_DELAY_MS = 500;

function publish(): void {
  const runtime = getHostRuntimeStore();
  if (!runtime.isHostRegistryLoaded()) return;
  const hosts = runtime.getHosts();
  if (hosts.length === 0) {
    void clearNeedsYouWidgetSnapshot();
    return;
  }
  const liveServerIds = new Set(
    hosts
      .map((host) => host.serverId)
      .filter((serverId) => {
        const snapshot = runtime.getSnapshot(serverId);
        return snapshot?.connectionStatus === "online" && snapshot.agentDirectoryStatus === "ready";
      }),
  );
  // With no computer connected there is nothing new to say; the widget expires the last count.
  if (liveServerIds.size === 0) return;
  const { sessions } = useSessionStore.getState();
  void writeNeedsYouWidgetSnapshot(
    buildNeedsYouWidgetSnapshot({
      items: selectActivityItems(sessions),
      liveServerIds,
      asksQuestion: (item) => {
        const pending = sessions[item.serverId]?.agents.get(item.agentId)?.pendingPermissions ?? [];
        return pending.length > 0 && pending.every((request) => request.kind === "question");
      },
      now: Date.now(),
    }),
  );
}

/** Keeps the iOS "Needs you" widget's counts current while the app runs. Mounted once at the root. */
export function useNeedsYouWidget(): void {
  const hosts = useHosts();
  const available = isNeedsYouWidgetAvailable();

  useEffect(() => {
    if (!available) return;
    const runtime = getHostRuntimeStore();
    const releases = hosts.map((host) => runtime.acquireDirectoryDemand(host.serverId));
    return () => releases.forEach((release) => release());
  }, [available, hosts]);

  useEffect(() => {
    if (!available) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        publish();
      }, RECOUNT_DELAY_MS);
    };
    let sessions = useSessionStore.getState().sessions;
    const stops = [
      useSessionStore.subscribe((state) => {
        if (state.sessions === sessions) return;
        sessions = state.sessions;
        schedule();
      }),
      getHostRuntimeStore().subscribeAll(schedule),
    ];
    const appState = AppState.addEventListener("change", schedule);
    schedule();
    return () => {
      stops.forEach((stop) => stop());
      appState.remove();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [available]);
}
