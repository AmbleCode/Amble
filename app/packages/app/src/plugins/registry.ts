// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { PluginTranslationRuntime } from "@getpaseo/plugin/client/host";
import { i18n } from "@/i18n/i18next";
import type { AudioEngine } from "@/audio";
import { useMemo, useSyncExternalStore } from "react";
import { QueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { supportsPeopleClient } from "@/features/account-billing/teams-people/availability/index";
import { assertPluginCompatibility } from "@getpaseo/protocol/plugin-requirements";
import foundationPackage from "../../package.json";
import { resolveAppVersion } from "@/utils/app-version";
import { createPluginClientRuntime } from "./client-runtime";
import {
  createMutableServerChannel,
  createServerAmbleApi,
  createServerPluginInvoke,
  type MutableServerChannel,
  type ServerChannel,
} from "./server-channel";
import { createPluginSubscribe } from "./subscriptions";
import { runPluginClientBundle } from "./evaluate";
import { ensurePluginRuntimeModules } from "./runtime-modules";
import { PluginEvaluationFailures, unsupportedPluginRuntime } from "./evaluation-failures";
import { pluginExecutionApprovals } from "./execution-approval";
import type { InstalledPlugin } from "./types";

type CatalogPlugin = Awaited<ReturnType<DaemonClient["getPluginCatalog"]>>[number];
export type PluginCatalogStatus = "loading" | "ready" | "error";

function pluginEvaluationError(error: unknown): string {
  if (unsupportedPluginRuntime(error))
    return "Unsupported in this runtime: the plugin requires blocked code evaluation.";
  return error instanceof Error ? error.message : String(error);
}

function assertAppCompatibility(
  entry: Pick<CatalogPlugin, "id" | "requirements">,
  app: { version: string | null; productVersion?: string | null },
): void {
  assertPluginCompatibility({
    ...entry,
    version: app.version,
    runtime: "app",
    productVersion: app.productVersion,
    // The host-side capabilities this app implements for add-ons. An add-on that needs one
    // not listed here loads on the host but fails to evaluate in the app, so keep this in
    // step with PluginService.extensionCapabilities on the daemon. chords-v1 is the optional
    // Amble Bots contribution bridge; see features/agent-session/bots/extensions.
    capabilities: [
      "plugin-dictation-audio-v1",
      "terminal-appearance-v1",
      "chords-v1",
      "host-sidebar-settings-v1",
      "teams-storage-v1",
      "context-links-v1",
      ...(supportsPeopleClient ? ["teams-people-v1"] : []),
    ],
  });
}

export class PluginRegistry {
  private readonly byHost = new Map<string, InstalledPlugin[]>();
  private readonly ambleOwned = new Map<string, Set<string>>();
  private readonly listeners = new Set<() => void>();
  private snapshot: InstalledPlugin[] = [];
  private readonly disposed = new WeakSet<InstalledPlugin>();
  private readonly evaluationErrors = new Map<string, string>();
  private readonly catalogStatuses = new Map<string, PluginCatalogStatus>();
  /** Server-anchored transport per host; outlives DaemonClient disconnects and swaps. */
  private readonly channels = new Map<string, ServerChannel>();
  private readonly directChannels = new Map<string, MutableServerChannel>();

  private readonly evaluationFailures: PluginEvaluationFailures;

  constructor(
    private readonly dependencies: {
      localeSource: import("@getpaseo/plugin/client/host").PluginLocaleSource;
      version: string | null;
      productVersion?: string | null;
      now?: () => number;
      createRuntime: typeof createPluginClientRuntime;
      /**
       * Checks whether `(serverId, pluginId)` is approved to evaluate client code.
       * Required so no caller can omit the gate; pass `null` only in unit tests that
       * exercise unrelated registry mechanics.
       */
      isExecutionApproved: ((serverId: string, pluginId: string) => boolean) | null;
      /** Whether this device blocked the plugin; a block also applies to Amble's own. */
      isExecutionBlocked?: (serverId: string, pluginId: string) => boolean;
    },
  ) {
    this.evaluationFailures = new PluginEvaluationFailures(dependencies.now);
  }

  isCompatible(entry: Pick<CatalogPlugin, "id" | "requirements">): boolean {
    try {
      assertAppCompatibility(entry, this.dependencies);
      return true;
    } catch {
      return false;
    }
  }

  private isAllowed(serverId: string, pluginId: string): boolean {
    // Amble's own plugins run without asking.
    if (this.ambleOwned.get(serverId)?.has(pluginId)) {
      return this.dependencies.isExecutionBlocked?.(serverId, pluginId) !== true;
    }
    return this.dependencies.isExecutionApproved === null
      ? true
      : this.dependencies.isExecutionApproved(serverId, pluginId);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): InstalledPlugin[] => this.snapshot;

  getEvaluationError(serverId: string, pluginId: string): string | undefined {
    return this.evaluationErrors.get(`${serverId}/${pluginId}`);
  }

  getCatalogStatus(serverId: string): PluginCatalogStatus {
    return this.catalogStatuses.get(serverId) ?? "loading";
  }

  setCatalogStatus(serverId: string, status: PluginCatalogStatus): void {
    if (this.catalogStatuses.get(serverId) === status) return;
    this.catalogStatuses.set(serverId, status);
    for (const listener of this.listeners) listener();
  }

  private resolveHostChannel(
    serverId: string,
    options: { client?: DaemonClient; channel?: ServerChannel },
  ): ServerChannel {
    if (options.channel) {
      const existingDirect = this.directChannels.get(serverId);
      if (existingDirect) {
        existingDirect.dispose();
        this.directChannels.delete(serverId);
      }
      this.channels.set(serverId, options.channel);
      return options.channel;
    }
    let direct = this.directChannels.get(serverId);
    if (!direct) {
      direct = createMutableServerChannel(serverId, options.client ?? null);
      this.directChannels.set(serverId, direct);
      this.channels.set(serverId, direct);
    } else if (options.client !== undefined) {
      direct.setClient(options.client);
    }
    return direct;
  }

  installCatalog(
    serverId: string,
    catalog: CatalogPlugin[],
    options: {
      replacePluginId?: string;
      client?: DaemonClient;
      channel?: ServerChannel;
      audio: Pick<AudioEngine, "play">;
    },
  ): boolean {
    const previous = this.byHost.get(serverId) ?? [];
    const previousErrors = this.hostEvaluationErrors(serverId);
    this.ambleOwned.set(
      serverId,
      new Set(catalog.filter((entry) => entry.ambleOwned).map((entry) => entry.id)),
    );
    const channel = this.resolveHostChannel(serverId, options);
    const previousTimelineBundles = previous
      .filter((plugin) => plugin.timelineTransformers.length > 0)
      .map((plugin) => `${plugin.id}\0${plugin.clientBundle}`);
    const preserved = catalog.flatMap((entry) => {
      if (!this.isAllowed(serverId, entry.id)) return [];
      const existing = previous.find(
        (plugin) =>
          plugin.id !== options.replacePluginId &&
          plugin.id === entry.id &&
          plugin.clientBundle === entry.clientBundle &&
          JSON.stringify(plugin.requirements) === JSON.stringify(entry.requirements),
      );
      return existing ? [existing] : [];
    });
    const removed = previous.filter((plugin) => !preserved.includes(plugin));
    if (removed.length > 0) {
      this.byHost.set(serverId, preserved);
      this.publish();
      for (const plugin of removed) this.dispose(plugin);
    }
    const installed = catalog.flatMap((entry) =>
      this.installPlugin({
        serverId,
        entry,
        preserved,
        replacePluginId: options.replacePluginId,
        channel,
        audio: options.audio,
      }),
    );
    const configuredIds = new Set(catalog.map((entry) => entry.id));
    for (const key of this.evaluationErrors.keys()) {
      if (key.startsWith(`${serverId}/`) && !configuredIds.has(key.slice(serverId.length + 1))) {
        this.evaluationErrors.delete(key);
        this.evaluationFailures.delete(key);
      }
    }
    this.byHost.set(serverId, installed);
    // An unchanged catalog keeps the snapshot, so timeline projections cached against the
    // installed transformers stay valid across a reconnect.
    const unchanged =
      installed.length === previous.length &&
      installed.every((plugin, index) => plugin === previous[index]) &&
      this.hostEvaluationErrors(serverId) === previousErrors;
    if (!unchanged) this.publish();
    const installedTimelineBundles = installed
      .filter((plugin) => plugin.timelineTransformers.length > 0)
      .map((plugin) => `${plugin.id}\0${plugin.clientBundle}`);
    return (
      previousTimelineBundles.length !== installedTimelineBundles.length ||
      previousTimelineBundles.some((bundle, index) => bundle !== installedTimelineBundles[index])
    );
  }

  /** Disposes any active installations for `serverId` that are no longer approved (e.g. blocked offline). */
  pruneDisallowed(serverId: string): void {
    const previous = this.byHost.get(serverId);
    if (!previous || previous.length === 0) return;
    const kept = previous.filter((plugin) => this.isAllowed(serverId, plugin.id));
    const removed = previous.filter((plugin) => !this.isAllowed(serverId, plugin.id));
    if (removed.length === 0) return;
    for (const plugin of removed) {
      this.evaluationErrors.delete(`${serverId}/${plugin.id}`);
    }
    this.byHost.set(serverId, kept);
    this.publish();
    for (const plugin of removed) this.dispose(plugin);
  }

  removeHost(serverId: string): void {
    this.ambleOwned.delete(serverId);
    const hadCatalog = this.catalogStatuses.delete(serverId);
    const installed = this.byHost.get(serverId);
    if (!installed) {
      this.directChannels.get(serverId)?.dispose();
      this.directChannels.delete(serverId);
      this.channels.delete(serverId);
      if (hadCatalog) {
        for (const listener of this.listeners) listener();
      }
      return;
    }
    for (const plugin of installed) this.dispose(plugin);
    for (const key of this.evaluationErrors.keys()) {
      if (key.startsWith(`${serverId}/`)) {
        this.evaluationErrors.delete(key);
        this.evaluationFailures.delete(key);
      }
    }
    this.byHost.delete(serverId);
    this.directChannels.get(serverId)?.dispose();
    this.directChannels.delete(serverId);
    this.channels.delete(serverId);
    this.publish();
  }

  // Keep the closures for one installation out of the scope that holds the previous catalog:
  // installCatalog owns the previous and removed arrays, and a closure created in its scope keeps
  // every one of them reachable, so a reloaded plugin's predecessor never left memory.
  private installPlugin({
    serverId,
    entry,
    preserved,
    replacePluginId,
    channel,
    audio,
  }: {
    serverId: string;
    entry: CatalogPlugin;
    preserved: InstalledPlugin[];
    replacePluginId?: string;
    channel: ServerChannel;
    audio: Pick<AudioEngine, "play">;
  }): InstalledPlugin[] {
    const key = `${serverId}/${entry.id}`;
    // Catalogs do not carry a separate plugin version. Include the complete bundle,
    // requirements and both runtime versions in the local failure identity.
    const identity = {
      bundle: entry.clientBundle,
      version: JSON.stringify([
        entry.requirements,
        this.dependencies.version,
        this.dependencies.productVersion,
      ]),
    };
    if (replacePluginId === entry.id) this.evaluationFailures.delete(key);
    if (this.evaluationFailures.skip(key, identity)) return [];
    let installation: InstalledPlugin | undefined;
    try {
      if (!entry.clientBundle) return [];
      assertAppCompatibility(entry, this.dependencies);
      if (!this.isAllowed(serverId, entry.id)) {
        this.evaluationErrors.delete(key);
        return [];
      }
      const existing = preserved.find(
        (plugin) => plugin.id === entry.id && plugin.clientBundle === entry.clientBundle,
      );
      if (existing) {
        this.evaluationErrors.delete(key);
        this.evaluationFailures.delete(key);
        return [existing];
      }
      const lifetime = new AbortController();
      installation = {
        lifetime,
        locale: this.dependencies.localeSource.getLocale(),
        i18n: new PluginTranslationRuntime(this.dependencies.localeSource),
        paseo: createServerAmbleApi({ channel, signal: lifetime.signal }),
        invoke: createServerPluginInvoke({
          channel,
          pluginId: entry.id,
          lifetime: lifetime.signal,
        }),
        subscribe: createPluginSubscribe({
          channel,
          pluginId: entry.id,
          lifetime: lifetime.signal,
        }),
        id: entry.id,
        serverId,
        clientBundle: entry.clientBundle,
        requirements: entry.requirements,
        queryClient: new QueryClient(),
        cleanup: () => undefined,
        surfaces: [],
        settingsScreens: [],
        sidebarViews: [],
        sidebarItems: { header: [], footer: [] },
        legacySidebarItems: [],
        workspaceRowBadgeItems: [],
        filePanels: [],
        composerItems: [],
        composerPillItems: [],
        newWorkspaceItems: [],
        workspacePanels: [],
        actions: [],
        keybindings: [],
        commandCenterItems: [],
        clientSlashCommands: [],
        attachmentSources: [],
        themes: [],
        chatFooterItems: [],
        timelineTransformers: [],
        timelineRenderers: [],
        notificationOpenHandlers: [],
        changesMenuItems: [],
      };
      const unsubscribeTranslations = installation.i18n.subscribe(() => this.publish());
      installation.lifetime.signal.addEventListener("abort", unsubscribeTranslations, {
        once: true,
      });
      const runtime = this.dependencies.createRuntime(installation, audio);
      ensurePluginRuntimeModules();
      const evaluated = runPluginClientBundle(
        { serverId, pluginId: entry.id },
        entry.clientBundle,
        runtime,
        () => this.publish(),
        serverId,
        installation.lifetime.signal,
      );
      Object.assign(installation, evaluated);
      const paseo = installation.paseo;
      installation.cleanup = async () => {
        const results = await Promise.allSettled([paseo.dispose(), evaluated.cleanup()]);
        const failures = results.filter((result) => result.status === "rejected");
        if (failures.length)
          throw new AggregateError(
            failures.map((result) => result.reason),
            "Plugin cleanup failed",
          );
      };
      this.evaluationErrors.delete(key);
      this.evaluationFailures.delete(key);
      return [installation];
    } catch (error) {
      installation?.lifetime.abort();
      installation?.i18n.dispose();
      void installation?.paseo
        .dispose()
        .catch((failure) => console.warn(`[Plugins] API cleanup failed for ${key}`, failure));
      this.evaluationErrors.set(key, pluginEvaluationError(error));
      this.evaluationFailures.record(key, identity, error);
      console.warn(`[Plugins] Failed to evaluate ${serverId}/${entry.id}`, error);
      return [];
    }
  }

  private hostEvaluationErrors(serverId: string): string {
    const prefix = `${serverId}/`;
    return JSON.stringify(
      [...this.evaluationErrors].filter(([key]) => key.startsWith(prefix)).sort(),
    );
  }

  private dispose(plugin: InstalledPlugin): void {
    if (this.disposed.has(plugin)) return;
    this.disposed.add(plugin);
    plugin.lifetime.abort();
    plugin.i18n.dispose();
    // TanStack's QueryClient subscribes to the online and focus managers when it mounts.
    // Unmount before clearing, or every replaced installation stays subscribed for the session.
    plugin.queryClient.unmount();
    plugin.queryClient.clear();
    try {
      void Promise.resolve(plugin.cleanup()).catch((error) => {
        console.warn(`[Plugins] Cleanup failed for ${plugin.serverId}/${plugin.id}`, error);
      });
    } catch (error) {
      console.warn(`[Plugins] Cleanup failed for ${plugin.serverId}/${plugin.id}`, error);
    }
  }

  private publish(): void {
    this.snapshot = [...this.byHost.values()]
      .flat()
      // A new presentation snapshot invalidates label selectors without replacing the installation lifetime.
      // eslint-disable-next-line no-map-spread
      .map((plugin) => ({ ...plugin, locale: plugin.i18n.locale }))
      .sort((left, right) =>
        `${left.serverId}/${left.id}`.localeCompare(`${right.serverId}/${right.id}`),
      );
    for (const listener of this.listeners) listener();
  }
}

export const pluginRegistry = new PluginRegistry({
  localeSource: {
    getLocale: () => i18n.resolvedLanguage ?? i18n.language,
    subscribe: (listener) => {
      i18n.on("languageChanged", listener);
      return () => {
        i18n.off("languageChanged", listener);
      };
    },
  },
  // requirements.paseo describes the foundation SDK, not Amble's display version.
  version: foundationPackage.version,
  productVersion: resolveAppVersion(),
  createRuntime: createPluginClientRuntime,
  isExecutionApproved: (serverId, pluginId) =>
    pluginExecutionApprovals.isApproved(serverId, pluginId),
  isExecutionBlocked: (serverId, pluginId) =>
    pluginExecutionApprovals.getEffectiveDecision(serverId, pluginId) === "declined",
});

export function useInstalledPlugins(): InstalledPlugin[] {
  return useSyncExternalStore(
    pluginRegistry.subscribe,
    pluginRegistry.getSnapshot,
    pluginRegistry.getSnapshot,
  );
}

export function useInstalledPlugin(serverId: string, pluginId: string): InstalledPlugin | null {
  return (
    useInstalledPlugins().find(
      (plugin) => plugin.serverId === serverId && plugin.id === pluginId,
    ) ?? null
  );
}

export function usePluginCatalogStatus(serverId: string | null | undefined): PluginCatalogStatus {
  return useSyncExternalStore(
    pluginRegistry.subscribe,
    () => (serverId ? pluginRegistry.getCatalogStatus(serverId) : "loading"),
    () => (serverId ? pluginRegistry.getCatalogStatus(serverId) : "loading"),
  );
}

/** Why the app could not run the plugin's client bundle, updated when the host's catalog changes. */
export function usePluginEvaluationError(serverId: string, pluginId: string): string | undefined {
  const read = () => pluginRegistry.getEvaluationError(serverId, pluginId);
  return useSyncExternalStore(pluginRegistry.subscribe, read, read);
}

export function usePluginInstallations(pluginId: string): InstalledPlugin[] {
  const installed = useInstalledPlugins();
  return useMemo(() => installed.filter((plugin) => plugin.id === pluginId), [installed, pluginId]);
}
