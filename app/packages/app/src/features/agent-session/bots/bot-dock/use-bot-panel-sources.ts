import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { AgentLifecycleStatus } from "@getpaseo/protocol/agent-lifecycle";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { buildRoutingCatalog } from "@/features/routing/amble-routing";
import { createHostAmbleRoutingClient } from "@/features/routing/amble-routing";
import type { AmbleRoutingDaemonClient } from "@/features/routing/amble-routing";
import { buildRows } from "@/features/routing/amble-routing";
import { createRoutingController } from "@/features/routing/amble-routing";
import type { RoutingController } from "@/features/routing/amble-routing";
import { AmbleRoutingError } from "@/features/routing/amble-routing";
import type { AmbleRoutingClient, RoutingRowModel } from "@/features/routing/amble-routing";
import type { ProviderContinueClient } from "@/features/providers/provider-continuation";
import type { RoutingLoad, Translate } from "./data";

/** The chat's own state as the host reports it, narrowed to what the panel reads. */
export interface PanelAgent {
  id: string;
  provider: string;
  model: string | null;
  status: AgentLifecycleStatus;
  pendingPermissions: number;
  labels: Readonly<Record<string, string>>;
}

/** The two client calls the panel makes: continue on another provider, change the model. */
export interface PanelClient extends ProviderContinueClient {
  setAgentModel(agentId: string, modelId: string | null): Promise<void>;
  /** Sets the Bot's own labels; absent clients cannot change the Bot's backup list. */
  updateAgent?(
    agentId: string,
    updates: { labels?: Record<string, string> },
  ): Promise<unknown>;
}

export interface PanelRouting {
  hostSupported: boolean;
  optIn: boolean;
  load: RoutingLoad;
  rows: RoutingRowModel[];
  saveError: string | undefined;
  setEnabled(id: string, enabled: boolean): void;
  move(id: string, delta: -1 | 1): void;
}

/** Everything the connected panel reads from existing owners, so a test can supply it directly. */
export interface BotPanelSources {
  agent: PanelAgent | null;
  providers: ProviderSelectorProvider[];
  providersLoading: boolean;
  /** The computer the composer's model picker reads, and its refresh when the picker opens. */
  serverId?: string | null;
  refreshProviders?: () => void;
  continueSupported: boolean;
  /** `server_info.features.providerConnectionSwitching`: without it every provider has one key. */
  connectionSwitching: boolean;
  client: PanelClient | null;
  routing: PanelRouting;
}

function routingSaveMessage(
  error: string | null,
  code: string | null,
  t: Translate,
): string | undefined {
  if (!error) return undefined;
  const suffix = code ? ` (${code})` : "";
  switch (error) {
    case "denied":
      return t("This session is not allowed to change the Routing list.") + suffix;
    case "offline":
      return t("The computer is offline, so the Routing list was not changed.") + suffix;
    case "conflict":
      return t("The Routing list changed on the computer. It was reloaded; try again.") + suffix;
    case "unknown":
      return t("The computer did not confirm the Routing change. It was reloaded.") + suffix;
    default:
      return t("Could not save the Routing list. Nothing changed.") + suffix;
  }
}

/**
 * Reads the Routing list through its existing controller. The list belongs to the host and is
 * shared by every chat, so edits made here are the same edits Settings makes. Nothing loads
 * until the panel is on screen, and a hidden panel stops reading.
 */
function usePanelRouting(input: {
  serverId: string;
  active: boolean;
  entries: ProviderSnapshotEntry[] | undefined;
}): PanelRouting {
  const { serverId, active, entries } = input;
  const { t } = useTranslation();
  const hostSupported = useHostFeature(serverId, "ambleRouting");
  // Amble Routing has no device-local opt-in; the host feature flag is the only gate.
  const optIn = true;
  const connected = useHostRuntimeIsConnected(serverId);
  const daemon = useHostRuntimeClient(serverId);
  const daemonRef = useRef(daemon);
  daemonRef.current = daemon;
  const client = useMemo<AmbleRoutingClient>(() => {
    const current = () => {
      const live = daemonRef.current as unknown as AmbleRoutingDaemonClient | null;
      if (!live) throw new AmbleRoutingError("offline");
      return createHostAmbleRoutingClient(live);
    };
    return {
      getList: () => current().getList(),
      saveList: (list, revision) => current().saveList(list, revision),
      getUsage: () => current().getUsage(),
    };
  }, []);
  const [controller] = useState<RoutingController>(() => createRoutingController({ client }));
  useEffect(() => () => controller.close(), [controller]);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const wanted = active && connected && hostSupported;
  const started = useRef(false);
  useEffect(() => {
    if (!wanted) return;
    if (!started.current || controller.getState().load.phase === "error") {
      started.current = true;
      void controller.load();
      return;
    }
    void controller.refreshUsage();
  }, [wanted, controller]);

  const catalog = useMemo(() => buildRoutingCatalog(entries), [entries]);
  const rows = useMemo(
    () =>
      buildRows({
        entries: state.entries,
        catalog,
        snapshot: state.snapshot,
        usage: state.usage,
        activeEntryId: state.activeEntryId,
        nowMs: Date.now(),
      }),
    [state.entries, state.snapshot, state.usage, state.activeEntryId, catalog],
  );
  const setEnabled = useCallback(
    (id: string, enabled: boolean) => controller.setEnabled(id, enabled),
    [controller],
  );
  const move = useCallback((id: string, delta: -1 | 1) => controller.move(id, delta), [controller]);
  // Before the first read nothing has been asked of the host, which is not the same as loading.
  const load: RoutingLoad = !wanted && state.load.phase === "loading" ? "off" : state.load.phase;
  return {
    hostSupported,
    optIn,
    load,
    rows,
    saveError: routingSaveMessage(state.saveError, state.saveCode, t as unknown as Translate),
    setEnabled,
    move,
  };
}

/**
 * The real reads behind the Bot panel: the chat's agent snapshot, the host provider list the
 * composer's model picker uses, the Continue feature flag, the daemon client and the Routing
 * list. `active` is false while the panel is hidden or the conversation is in the background, so
 * a retained panel does not read from the host.
 */
export function useBotPanelSources(input: {
  serverId: string;
  agentId: string;
  active: boolean;
}): BotPanelSources {
  const { serverId, agentId, active } = input;
  const agent = useSessionStore((state) => state.sessions[serverId]?.agents.get(agentId) ?? null);
  const snapshot = useProvidersSnapshot(serverId, { enabled: active });
  const continueSupported = useHostMayHaveFeature(serverId, "providerContinuation");
  const connectionSwitching = useHostFeature(serverId, "providerConnectionSwitching");
  const daemon = useHostRuntimeClient(serverId);
  const routing = usePanelRouting({ serverId, active, entries: snapshot.entries });
  const providers = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(snapshot.entries, {
        selectedProvider: agent?.provider ?? null,
      }),
    [snapshot.entries, agent?.provider],
  );
  const { refetchIfStale } = snapshot;
  const refreshProviders = useCallback(() => refetchIfStale(null), [refetchIfStale]);
  const panelAgent = useMemo<PanelAgent | null>(
    () =>
      agent
        ? {
            id: agent.id,
            provider: agent.provider,
            model: agent.model,
            status: agent.status,
            pendingPermissions: agent.pendingPermissions.length,
            labels: agent.labels,
          }
        : null,
    [agent],
  );
  return {
    agent: panelAgent,
    providers,
    providersLoading: snapshot.isLoading,
    serverId,
    refreshProviders,
    continueSupported,
    connectionSwitching,
    client: daemon,
    routing,
  };
}
