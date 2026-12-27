// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { CancelledError } from "@tanstack/react-query";
import type { AudioEngine } from "@/audio";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { fetchProvidersSnapshot } from "@/data/providers-snapshot";
import type { PluginExecutionApprovals } from "./execution-approval/store";
import type { PluginRegistry } from "./registry";
import type { ServerChannel } from "./server-channel";
import { pluginSettingsKey, pluginSettingsPrefix } from "./settings/query";

type CatalogPlugin = Awaited<ReturnType<DaemonClient["getPluginCatalog"]>>[number];

/**
 * Plugins Amble used to ship. An older computer still offers them; this app neither asks about nor
 * loads them.
 */
const RETIRED_PLUGIN_IDS: ReadonlySet<string> = new Set(["claude-code-mods"]);

/**
 * Add-ons that ship inside Amble, which no computer's copy is asked about (owner decision
 * 2026-12-27). Keep with `BUNDLED_ADDON_IDS` in the server's plugins/builtin/addons.ts.
 *
 * The risk the owner accepted: a tampered computer can mark its own code as one of these and run it
 * here unasked. The app cannot check the code itself, since each computer builds its own bundle.
 */
export const SHIPPED_ADDON_IDS: ReadonlySet<string> = new Set(["genui"]);

interface CatalogSyncInput {
  serverId: string;
  client: DaemonClient;
  channel?: ServerChannel;
  audio: Pick<AudioEngine, "play">;
  connected: boolean;
  /** `null` while `server_info` has not yet arrived for this host. */
  supported: boolean | null;
  supportsProviderSnapshots?: boolean;
  pluginManagementSupported?: boolean;
  /**
   * Whether every `ambleOwned` mark from this computer is honoured; `null` while unknown. Without
   * it only the marks on `SHIPPED_ADDON_IDS` are.
   */
  ambleOwnedTrusted?: boolean | null;
  registry: Pick<
    PluginRegistry,
    "installCatalog" | "getSnapshot" | "removeHost" | "setCatalogStatus"
  > &
    Partial<Pick<PluginRegistry, "getCatalogStatus" | "isCompatible" | "pruneDisallowed">>;
  approvals?: Pick<
    PluginExecutionApprovals,
    "load" | "reconcileHostPlugins" | "clearHostPending" | "subscribe"
  > &
    Partial<Pick<PluginExecutionApprovals, "getDecidedPluginIds" | "pruneHostPlugins">>;
  onCatalogChanged?: () => void;
}

export function syncPluginCatalog({
  serverId,
  client,
  channel,
  audio,
  connected,
  supported,
  supportsProviderSnapshots = false,
  pluginManagementSupported = false,
  ambleOwnedTrusted = false,
  registry,
  approvals,
  onCatalogChanged,
}: CatalogSyncInput): () => void {
  if (supported === null) {
    // Plugin support is unknown until `server_info` arrives; keep status "loading" so cold-launch
    // plugin notification taps wait instead of falling back prematurely.
    return () => {};
  }
  if (!supported) {
    approvals?.clearHostPending(serverId);
    registry.removeHost(serverId);
    registry.setCatalogStatus(serverId, "ready");
    return () => {};
  }
  // A dropped socket reconnects or fails over to a new client, so installations and pending
  // approvals stay intact offline. Keep enforcing local block decisions immediately.
  // The catalog also waits until it is known whether this computer's `ambleOwned` marks count,
  // so Amble's plugins are not asked about and then withdrawn.
  if (!connected || ambleOwnedTrusted === null) {
    return (
      approvals?.subscribe(() => {
        registry.pruneDisallowed?.(serverId);
      }) ?? (() => {})
    );
  }
  if (registry.getCatalogStatus?.(serverId) !== "ready") {
    registry.setCatalogStatus(serverId, "loading");
  }
  const installationOptions = { client, channel, audio };
  let cancelled = false;
  const abortController = new AbortController();
  let latestCatalog: CatalogPlugin[] | null = null;
  let applying = false;
  let refreshQueue = Promise.resolve();
  async function prepareProviderIcons() {
    if (!supportsProviderSnapshots) return;
    try {
      await fetchProvidersSnapshot({
        client,
        serverId,
        cwd: null,
        signal: abortController.signal,
      });
    } catch (error) {
      if (!cancelled && !(error instanceof CancelledError)) {
        console.warn(`[Plugins] Failed to load provider icons for ${serverId}`, error);
      }
    }
  }
  function applyCatalog(replacePluginId?: string) {
    if (cancelled || !latestCatalog || applying) return;
    applying = true;
    try {
      if (approvals) {
        const promptableIds = latestCatalog
          .filter(
            (entry) =>
              !entry.ambleOwned &&
              Boolean(entry.clientBundle) &&
              (registry.isCompatible?.(entry) ?? true),
          )
          .map((entry) => entry.id);
        approvals.reconcileHostPlugins(serverId, promptableIds);
      }
      registry.installCatalog(serverId, latestCatalog, { ...installationOptions, replacePluginId });
    } finally {
      applying = false;
    }
  }
  function refresh(replacePluginId?: string) {
    refreshQueue = refreshQueue.then(async () => {
      if (cancelled) return undefined;
      if (registry.getCatalogStatus?.(serverId) !== "ready") {
        registry.setCatalogStatus(serverId, "loading");
      }
      await prepareProviderIcons();
      if (cancelled) return undefined;
      try {
        const [catalog] = await Promise.all([client.getPluginCatalog(), approvals?.load()]);
        if (cancelled) return undefined;
        if (
          approvals?.getDecidedPluginIds &&
          approvals.pruneHostPlugins &&
          pluginManagementSupported
        ) {
          const catalogIds = new Set(catalog.map((entry) => entry.id));
          const missingDecided = approvals
            .getDecidedPluginIds(serverId)
            .some((id) => !catalogIds.has(id));
          if (missingDecided) {
            const installed = await client.listPlugins().catch(() => null);
            if (cancelled) return undefined;
            if (installed !== null) {
              // Built-in plugins run without appearing in the installed list.
              approvals.pruneHostPlugins(serverId, [
                ...catalogIds,
                ...installed.map((item) => item.id),
              ]);
            }
          }
        }
        const offered = catalog.filter((entry) => !RETIRED_PLUGIN_IDS.has(entry.id));
        latestCatalog = ambleOwnedTrusted
          ? offered
          : offered.map((entry) =>
              Object.assign({}, entry, {
                ambleOwned: entry.ambleOwned === true && SHIPPED_ADDON_IDS.has(entry.id),
              }),
            );
        applyCatalog(replacePluginId);
        registry.setCatalogStatus(serverId, "ready");
      } catch (error) {
        if (!cancelled) {
          if (registry.getCatalogStatus?.(serverId) !== "ready") {
            registry.setCatalogStatus(serverId, "error");
          }
          console.warn(`[Plugins] Failed to load catalog for ${serverId}`, error);
        }
      }
      return undefined;
    });
    return refreshQueue;
  }
  const unsubscribeApprovals = approvals?.subscribe(() => {
    if (cancelled) return;
    if (latestCatalog) {
      applyCatalog();
      return;
    }
    registry.pruneDisallowed?.(serverId);
  });
  const observation = client.observeEvents([
    "status.plugin_catalog_changed",
    "status.plugin_settings_changed",
  ]);
  observation.subscribe({
    snapshot: () => {
      void refresh().then(() => {
        if (cancelled) return undefined;
        // Retained replicas miss offline writes and do not refetch when a screen mounts.
        for (const plugin of registry.getSnapshot()) {
          if (plugin.serverId !== serverId) continue;
          void plugin.queryClient.invalidateQueries({
            queryKey: pluginSettingsPrefix,
            refetchType: "all",
          });
        }
        return undefined;
      });
    },
    update: (message) => {
      if (message.type !== "status") return;
      if (message.payload.status === "plugin_settings_changed") {
        const { pluginId, settingsId } = message.payload;
        if (typeof settingsId === "string") {
          const plugin = registry
            .getSnapshot()
            .find((item) => item.serverId === serverId && item.id === pluginId);
          void plugin?.queryClient.invalidateQueries({ queryKey: pluginSettingsKey(settingsId) });
        }
      }
      if (message.payload.status === "plugin_catalog_changed") {
        onCatalogChanged?.();
        const pluginId = message.payload.pluginId;
        if (typeof pluginId === "string") void refresh(pluginId);
      }
    },
  });
  return () => {
    cancelled = true;
    abortController.abort();
    unsubscribeApprovals?.();
    void observation
      .release()
      .catch((error) => console.warn("[Plugins] Failed to release catalog", error));
  };
}
