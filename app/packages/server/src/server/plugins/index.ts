// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import type { UsageReference } from "../agent/agent-sdk-types.js";
import type { UsageResetProvider } from "../usage-resets/index.js";
import type { PluginSessionsRuntime } from "./agent-tools.js";
import type { PluginLifecycle } from "./lifecycle/index.js";
import path from "node:path";
import { stat, rm } from "node:fs/promises";
import type pino from "pino";
import type {
  DerivableAdapter,
  ProviderInstallation,
  ProviderRegistration,
} from "@getpaseo/plugin/server/provider";
import type { HostedProviderRegistration } from "../agent/plugin-provider.js";
import {
  PluginIdSchema,
  type PluginLogEntry,
  type PluginListItem,
  type PluginSource,
  type PluginSourceStatusItem,
  type PluginSourceUpdateItem,
  type PluginUpdateSelection,
  type PluginUpdateProposal,
  type PluginInstallPreview,
  type PluginUpdatePreview,
  type PluginUpdateResult,
} from "@getpaseo/protocol/messages";
import { parsePluginSourceReference } from "@getpaseo/protocol/plugin-source-reference";
import { assertPluginCompatibility } from "@getpaseo/protocol/plugin-requirements";
import { BUILTIN_PROVIDER_IDS } from "@getpaseo/protocol/provider-manifest";
import type { DaemonConfigStore } from "../daemon-config-store.js";
import { type ManagedPluginCandidate, ManagedPluginSources } from "./managed-source.js";
import { readPluginManifest } from "./manifest.js";
import { readInstalledPluginConfiguration } from "./configuration-snapshot.js";
import { expandTilde } from "../../utils/path.js";
import { runPluginBuild } from "./preparation.js";
import { PluginRuntime, type PluginWorktreeManagerRuntime } from "./runtime.js";
import type { PluginRuntimeSubscription } from "./runtime-subscription.js";
import { BuiltinPluginLoader, retiredBuiltinPlugins, type BuiltinPlugin } from "./builtin/index.js";
import { adoptPluginSwitch } from "./global-switch.js";
import { ConnectedAccountGrants } from "./connected-accounts.js";
import { resolveEntryPaths } from "./entries.js";
import {
  bundledAddonVersion,
  dropUnbundledAddonEntries,
  removeRetiredGenerativeUi,
  releaseInstallVersion,
  samePluginPath,
  type BundledAddonLoader,
} from "./builtin/addons.js";
import { gt } from "semver";
import {
  openReinstallOffers,
  recordReinstallOffers,
} from "../../features/plugin-inventory/reinstall-offers/index.js";
import type {
  PluginProviderInstallationMetadata,
  PluginProviderMetadata,
  PluginTunnelProviderMetadata,
  PluginUsageSourceMetadata,
} from "./plugin-process-protocol.js";
import type { RegisteredTunnelProvider, TunnelManager } from "../tunnels/index.js";
import { readPluginListIcon, readPluginProviderIcon } from "./provider-icon.js";
import {
  type AgentUsageLookup,
  type ListUsageReportsOptions,
  type UsageObservation,
  UsageSourceRegistry,
} from "./usage-sources/index.js";
import {
  MIGRATED_FEATURES,
  featureForLegacyMessage,
  featureForProvider,
  type LegacyMessageAccess,
  type MigratedFeature,
} from "./migrated-features.js";
import type { UsageReportEntry } from "@getpaseo/protocol/messages";

const USAGE_DISCOVERY_TTL_MS = 60_000;
const BUILTIN_PROVIDER_ID_SET: ReadonlySet<string> = new Set(BUILTIN_PROVIDER_IDS);

interface PluginRuntimePort {
  sessionAttachments?: PluginRuntime["sessionAttachments"];
  isToolPluginAvailable?: PluginRuntime["isToolPluginAvailable"];
  callTool?: PluginRuntime["callTool"];
  emit?: PluginLifecycle["emit"];
  hasHook?(name: Parameters<PluginLifecycle["emit"]>[0]): boolean;
  drainEvents?: PluginRuntime["drainEvents"];
  before?: PluginLifecycle["before"];
  wait?: PluginLifecycle["wait"];
  checkWorkspaceArchive?: PluginRuntime["checkWorkspaceArchive"];
  hasWorktreeManager?: PluginWorktreeManagerRuntime["hasWorktreeManager"];
  createWorktree?: PluginWorktreeManagerRuntime["createWorktree"];
  removeWorktree?: PluginWorktreeManagerRuntime["removeWorktree"];
  restoreWorktree?: PluginWorktreeManagerRuntime["restoreWorktree"];
  catalog: PluginRuntime["catalog"];
  invoke(pluginId: string, method: string, input: unknown): Promise<unknown>;
  startSubscription: PluginRuntime["startSubscription"];
  getAgentTools?: PluginRuntime["getAgentTools"];
  isAgentToolCurrent?: PluginRuntime["isAgentToolCurrent"];
  invokeAgentTool?: PluginRuntime["invokeAgentTool"];
  getLogs(pluginId: string): PluginLogEntry[];
  clearLogs(pluginId: string): void;
  getProviderRegistrations?(pluginId: string): readonly PluginProviderMetadata[];
  getUsageSourceRegistrations(pluginId: string): readonly PluginUsageSourceMetadata[];
  identifyUsage?: PluginRuntime["identifyUsage"];
  getTunnelProviderRegistrations?(pluginId: string): readonly PluginTunnelProviderMetadata[];
  getTunnelProviderStatus?: PluginRuntime["getTunnelProviderStatus"];
  openTunnel?: PluginRuntime["openTunnel"];
  fetchUsage: PluginRuntime["fetchUsage"];
  discoverUsage: PluginRuntime["discoverUsage"];
  connectProvider: PluginRuntime["connectProvider"];
  getProviderCatalogCacheKey?: PluginRuntime["getProviderCatalogCacheKey"];
  getProviderStatus?: PluginRuntime["getProviderStatus"];
  resolveProviderDerivation?: PluginRuntime["resolveProviderDerivation"];
  getLegacyMessages?: PluginRuntime["getLegacyMessages"];
  invokeLegacyMessage?: PluginRuntime["invokeLegacyMessage"];
  callProviderInstance?: PluginRuntime["callProviderInstance"];
  inspectProviderInstallation?: PluginRuntime["inspectProviderInstallation"];
  checkProviderUpdates?: PluginRuntime["checkProviderUpdates"];
  updateProvider?: PluginRuntime["updateProvider"];
  validatePlugin?(path: string): Promise<void>;
  startPlugin(pluginId: string, path: string, canPublish: () => boolean): Promise<void>;
  startBuiltinPlugin?(plugin: BuiltinPlugin): Promise<void>;
  stopPluginById(pluginId: string): Promise<boolean>;
  stopAll(): Promise<void>;
  subscribe(listener: (pluginId: string, error?: string) => void): () => void;
  subscribeUnexpectedExit?(listener: (pluginId: string, reason: string) => void): () => void;
  bindPaseoSessionHost(sessionHost: Parameters<PluginRuntime["bindPaseoSessionHost"]>[0]): void;
}

interface PluginServiceDependencies {
  foundationVersion?: string;
  usageResets?: UsageResetProvider;
  usageAgents?: AgentUsageLookup;
  /** Registry clock, so tests can advance past the forced-refresh throttle without waiting. */
  usageNow?: () => number;
  tunnelManager?: TunnelManager;
  settingsDirectory?: string;
  runtime?: PluginRuntimePort;
  managedSources?: ManagedPluginSources;
  builtinPlugins?: BuiltinPluginLoader;
  /** Add-ons that ship with the app; registered in the plugin config at every start. */
  bundledAddons?: BundledAddonLoader;
  /**
   * The host's private home. Official add-on downloads live in `<home>/addons`; with it, a newer
   * release install of a bundled add-on is kept over the copy that ships with the app.
   */
  home?: string;
  /** Defaults to the host table; tests and removal commits supply their own. */
  migratedFeatures?: readonly MigratedFeature[];
  onRequiredPluginFailure?: (failure: { pluginId: string; reason: string }) => void;
}

/** A previous-release request the host routes to a plugin that owns the moved feature. */
export type LegacyMessageRoute = { access: LegacyMessageAccess } & (
  | { kind: "delegate"; responseType: string; invoke(input: unknown): Promise<unknown> }
  | { kind: "moved"; featureLabel: string; pluginId: string }
);

function resolvePluginStatus(input: {
  enabled: boolean;
  allowed: boolean;
  running: boolean;
}): PluginListItem["status"] {
  if (!input.enabled || !input.allowed) return "disabled";
  return input.running ? "running" : "failed";
}

export class PluginService {
  private readonly foundationVersion: string;
  private readonly runtime: PluginRuntimePort;
  private readonly managedSources: ManagedPluginSources | null;
  private readonly builtinPluginIds: ReadonlySet<string>;
  private readonly builtinPlugins: BuiltinPluginLoader;
  private readonly logger: pino.Logger;
  private readonly errors = new Map<string, string>();
  /**
   * Restarts in progress. A restart stops the plugin before its replacement starts; a session refresh waits for it,
   * so the gap never reads as the plugin's removal. A restart that fails to start reads as one.
   */
  private readonly restarts = new Set<Promise<void>>();
  /** Restarts of required plugins in progress; pre-launch hooks wait so launches never skip a required plugin. */
  private readonly requiredRestarts = new Set<Promise<void>>();
  private readonly connectedAccounts: ConnectedAccountGrants;
  private readonly listeners = new Set<(pluginId: string) => void>();
  private readonly providers = new Map<string, HostedProviderRegistration>();
  private readonly usageSources: UsageSourceRegistry;
  private readonly usageSourceIdsByPlugin = new Map<string, string[]>();
  private readonly tunnelManager: TunnelManager | null;
  private readonly tunnelProviderIdsByPlugin = new Map<string, string[]>();
  private readonly providerIdsByPlugin = new Map<string, readonly string[]>();
  private readonly legacyDelegates = new Map<string, string>();
  private readonly legacyTypesByPlugin = new Map<string, readonly string[]>();
  private readonly migratedFeatures: readonly MigratedFeature[];
  private readonly providerListeners = new Set<() => void>();
  private lifecycle = Promise.resolve();
  /** Blocks installed add-on starts before `start()` and after `stopAllPlugins()`. */
  private globalStartsBlocked = true;
  private readonly pendingOperations = new Map<
    string,
    { kind: "disable" | "remove"; completion: Promise<void> }
  >();
  private startOnce: Promise<void> | undefined;
  private startupComplete = false;
  private stopping = false;
  private requiredFailureReported = false;
  private readonly settingsListeners = new Set<(pluginId: string, settingsId: string) => void>();

  constructor(
    logger: pino.Logger,
    private readonly configStore: DaemonConfigStore,
    private readonly daemonVersion: string,
    private readonly dependencies: PluginServiceDependencies = {},
  ) {
    this.logger = logger.child({ module: "plugin-service" });
    this.foundationVersion = dependencies.foundationVersion ?? daemonVersion;
    this.migratedFeatures = dependencies.migratedFeatures ?? MIGRATED_FEATURES;
    this.usageSources = new UsageSourceRegistry(
      dependencies.usageNow ?? Date.now,
      300_000,
      this.logger,
      dependencies.usageAgents,
      20_000,
      USAGE_DISCOVERY_TTL_MS,
      { forcedMinIntervalMs: 60_000, serveExpired: true },
    );
    this.tunnelManager = dependencies.tunnelManager ?? null;
    this.connectedAccounts = new ConnectedAccountGrants(dependencies.home);
    this.runtime =
      dependencies.runtime ??
      new PluginRuntime(logger, daemonVersion, {
        foundationVersion: this.foundationVersion,
        migratedFeatures: this.migratedFeatures,
        settingsDirectory: dependencies.settingsDirectory,
        connectedAccountsAllowed: (pluginId) => this.connectedAccounts.has(pluginId),
        onSettingsChanged: (pluginId, settingsId) => {
          this.usageSources.invalidateDiscovery();
          for (const listener of this.settingsListeners) listener(pluginId, settingsId);
        },
        onTunnelProvidersChanged: (pluginId) => {
          void this.syncTunnelProviders(pluginId).catch((error) => {
            this.logger.warn(
              { err: error, pluginId },
              "Failed to synchronize plugin tunnel providers",
            );
          });
        },
      });
    this.managedSources = dependencies.managedSources ?? null;
    this.builtinPlugins = dependencies.builtinPlugins ?? new BuiltinPluginLoader(undefined, []);
    this.builtinPluginIds = this.builtinPlugins.ids;
    this.runtime.subscribe((pluginId, error) => {
      this.removeProviderRegistrations(pluginId);
      this.removeUsageSources(pluginId);
      void this.removeTunnelProviders(pluginId);
      if (error) this.errors.set(pluginId, error);
      this.notify(pluginId);
    });
    this.runtime.subscribeUnexpectedExit?.((pluginId, reason) => {
      if (!this.startupComplete || this.stopping) return;
      if (!this.isEnabledRequired(pluginId)) return;
      this.reportRequiredPluginFailure(pluginId, reason);
    });
  }

  hasHook(name: Parameters<PluginLifecycle["emit"]>[0]): boolean {
    return this.runtime.hasHook?.(name) ?? false;
  }

  readonly emit: PluginLifecycle["emit"] = (name, event) => {
    this.runtime.emit?.(name, event);
  };

  readonly openSession: PluginSessionsRuntime["openSession"] = async (request) => {
    await this.waitForRequiredPluginsReady();
    if (this.runtime.sessionAttachments) return this.runtime.sessionAttachments.open(request);
    return { ...request, tools: [], mcpServers: {}, mcpServerOwners: {} };
  };

  readonly sessionLaunched: PluginSessionsRuntime["sessionLaunched"] = (agentId) => {
    this.runtime.sessionAttachments?.launched(agentId);
  };

  readonly sessionLaunchFailed: PluginSessionsRuntime["sessionLaunchFailed"] = (agentId) => {
    this.runtime.sessionAttachments?.launchFailed(agentId);
  };

  readonly refreshSession: PluginSessionsRuntime["refreshSession"] = async (agentId, options) => {
    while (this.restarts.size > 0) await Promise.all(this.restarts);
    await this.waitForRequiredPluginsReady();
    return (await this.runtime.sessionAttachments?.refresh(agentId, options)) ?? { stale: false };
  };

  readonly sessionTools: PluginSessionsRuntime["sessionTools"] = (agentId) => {
    return this.runtime.sessionAttachments?.tools(agentId) ?? [];
  };

  readonly closeSession: PluginSessionsRuntime["closeSession"] = (agentId) => {
    this.runtime.sessionAttachments?.close(agentId);
  };

  readonly callTool: PluginSessionsRuntime["callTool"] = async (
    pluginId,
    pluginInstanceId,
    agent,
    name,
    input,
    signal,
  ) => {
    if (!this.runtime.isToolPluginAvailable?.(pluginId, pluginInstanceId) || !this.runtime.callTool)
      return { isError: true, text: `Plugin is not available: ${pluginId}` };
    return this.runtime.callTool(pluginId, pluginInstanceId, agent, name, input, signal);
  };

  readonly wait: PluginLifecycle["wait"] = async (name, payload) => {
    await this.runtime.wait?.(name, payload);
  };

  async drainEvents(): Promise<void> {
    await this.runtime.drainEvents?.();
  }

  readonly before: PluginLifecycle["before"] = async (name, request) => {
    await this.waitForRequiredPluginsReady();
    if (this.runtime.before) {
      return this.runtime.before(name, request);
    }
    return request;
  };

  readonly checkWorkspaceArchive: PluginRuntime["checkWorkspaceArchive"] = async (
    workspace,
    options,
  ) => {
    await this.waitForRequiredPluginsReady();
    return (await this.runtime.checkWorkspaceArchive?.(workspace, options)) ?? [];
  };

  readonly hasWorktreeManager: PluginWorktreeManagerRuntime["hasWorktreeManager"] = (options) => {
    return this.runtime.hasWorktreeManager?.(options) ?? false;
  };

  readonly createWorktree: PluginWorktreeManagerRuntime["createWorktree"] = async (
    request,
    options,
  ) => {
    return (await this.runtime.createWorktree?.(request, options)) ?? null;
  };

  readonly removeWorktree: PluginWorktreeManagerRuntime["removeWorktree"] = async (
    request,
    options,
  ) => {
    return (await this.runtime.removeWorktree?.(request, options)) ?? null;
  };

  readonly restoreWorktree: PluginWorktreeManagerRuntime["restoreWorktree"] = async (
    request,
    options,
  ) => {
    return (await this.runtime.restoreWorktree?.(request, options)) ?? null;
  };

  subscribeSettings(listener: (pluginId: string, settingsId: string) => void): () => void {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  }

  subscribe(listener: (pluginId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  bindPaseoSessionHost(sessionHost: Parameters<PluginRuntime["bindPaseoSessionHost"]>[0]): void {
    this.runtime.bindPaseoSessionHost(sessionHost);
  }

  /**
   * Routes a request type that previous-release clients still send. Returns undefined for types
   * no migrated feature owns, so the host's own handler runs. For a migrated type it returns the
   * owner's delegate, or the "install the plugin" state while no owner is running.
   */
  routeLegacyMessage(messageType: string): LegacyMessageRoute | undefined {
    const feature = featureForLegacyMessage(this.migratedFeatures, messageType);
    if (!feature) return undefined;
    const owner = this.legacyDelegates.get(messageType);
    if (!owner || !this.runtime.invokeLegacyMessage) {
      return {
        kind: "moved",
        featureLabel: feature.label,
        pluginId: feature.pluginId,
        access: feature.legacyAccess,
      };
    }
    const invoke = this.runtime.invokeLegacyMessage.bind(this.runtime);
    return {
      kind: "delegate",
      access: feature.legacyAccess,
      responseType: feature.legacyMessages[messageType]!,
      invoke: (input) => invoke(owner, messageType, input),
    };
  }

  /**
   * The access every RPC of a migrated feature's owner plugin needs, at least what the removed
   * host implementation required. Undefined for any other plugin.
   */
  rpcAccessFor(pluginId: string): LegacyMessageAccess | undefined {
    return this.migratedFeatures.find((feature) => feature.pluginId === pluginId)?.legacyAccess;
  }

  getProviderRegistrations(): readonly HostedProviderRegistration[] {
    return [...this.providers.values()].sort((left, right) => left.id.localeCompare(right.id));
  }

  listUsageReports(options?: ListUsageReportsOptions) {
    return this.usageSources.listReports(options);
  }

  readUsageReset(reportId: string) {
    return this.usageSources.readReset(reportId);
  }

  consumeUsageReset(reportId: string, idempotencyKey: string, authorized: () => boolean) {
    return this.usageSources.consumeReset(reportId, idempotencyKey, authorized);
  }

  resolveUsageReference(reference: UsageReference) {
    return this.usageSources.resolveReference(reference);
  }

  resolveTargetUsageReports(...args: Parameters<UsageSourceRegistry["resolveTargetReports"]>) {
    return this.usageSources.resolveTargetReports(...args);
  }

  listLegacyUsage() {
    return this.usageSources.listLegacyUsage();
  }

  subscribeUsageReports(listener: (entry: UsageReportEntry) => void): () => void {
    return this.usageSources.subscribe(listener);
  }

  /** Read-only: the usage windows already held for an agent's account; never fetches. */
  cachedAgentUsageWindows(agentId: string) {
    return this.usageSources.cachedAgentWindows(agentId);
  }

  /** Merges usage an agent observed into its account's report; see UsageSourceRegistry. */
  observeUsage(agentId: string, observation: UsageObservation): void {
    void this.usageSources.observeUsage(agentId, observation).catch((error) => {
      this.logger.warn({ err: error, agentId }, "Failed to apply observed usage");
    });
  }

  subscribeProviderRegistrations(listener: () => void): () => void {
    this.providerListeners.add(listener);
    return () => this.providerListeners.delete(listener);
  }

  /** Idempotent: every caller waits for the one start, so none sees a half-started service. */
  start(): Promise<void> {
    this.startOnce ??= this.runStart();
    return this.startOnce;
  }

  /**
   * Bundled add-ons always appear in the plugin list. A missing entry is added, and an entry
   * whose path moved (reinstall, relocated app) is repointed. The person's enabled choice is kept.
   */
  /**
   * The version of the release install a bundled add-on's entry points at, while it is strictly
   * newer than the copy that ships with the app; otherwise null. Never downgrades: a release
   * install is kept when the bundled copy states no version.
   */
  private async newerReleaseInstall(
    addon: { id: string; directory: string },
    sourcePath: string,
  ): Promise<string | null> {
    const home = this.dependencies.home;
    if (!home) return null;
    const released = releaseInstallVersion(sourcePath, home, addon.id);
    if (!released || !(await stat(sourcePath).catch(() => null))?.isDirectory()) return null;
    const bundled = await bundledAddonVersion(addon.directory);
    return !bundled || gt(released, bundled) ? released : null;
  }

  private async registerBundledAddons(): Promise<void> {
    const dropped = await dropUnbundledAddonEntries(
      this.dependencies.bundledAddons,
      this.configStore,
      this.logger,
    );
    if (this.dependencies.home && dropped.length > 0) {
      await recordReinstallOffers(this.dependencies.home, dropped).catch((error: unknown) =>
        this.logger.warn({ err: error }, "Could not record add-on reinstall offers"),
      );
    }
    const addons = this.dependencies.bundledAddons?.list() ?? [];
    if (addons.length === 0) return;
    const current = this.configStore.get().plugins ?? {};
    const home = this.dependencies.home;
    // An entry already on the bundled copy, or on a newer release install of it, stays.
    const kept = await Promise.all(
      addons.map(async (addon) => {
        const entry = current[addon.id];
        if (entry && samePluginPath(entry.path, addon.directory)) return true;
        return Boolean(entry && (await this.newerReleaseInstall(addon, entry.path)));
      }),
    );
    const stale = addons.filter((_addon, index) => !kept[index]);
    if (stale.length === 0) return;
    // The app caught up with a release install: that folder is no longer used. Only the add-on
    // download's own `<home>/addons/<id>-<version>-<suffix>` folders are ever removed.
    const superseded = stale.flatMap((addon) => {
      const entry = current[addon.id];
      return entry && home && releaseInstallVersion(entry.path, home, addon.id) !== null
        ? [path.resolve(entry.path)]
        : [];
    });
    await this.configStore.patch((config) => {
      const plugins = { ...config.plugins };
      for (const addon of stale) {
        // A directory source needs its `source` discriminator or the whole config patch fails
        // validation and no add-on registers. A saved `enabled` choice overrides the default.
        plugins[addon.id] = {
          enabled: true,
          ...plugins[addon.id],
          source: "directory",
          path: addon.directory,
        };
      }
      return { plugins };
    });
    this.configStore.recordStartupPluginEntries(stale.map((addon) => addon.id));
    for (const folder of superseded) {
      await rm(folder, { recursive: true, force: true }).catch((error: unknown) =>
        this.logger.warn({ err: error, folder }, "Could not remove a superseded add-on download"),
      );
    }
  }

  private async runStart(): Promise<void> {
    await this.connectedAccounts.load();
    if (this.dependencies.home) {
      await adoptPluginSwitch(this.dependencies.home, this.configStore, this.logger).catch(
        (error: unknown) => this.logger.error({ err: error }, "Failed to adopt the plugin switch"),
      );
    }
    await removeRetiredGenerativeUi(
      this.dependencies.bundledAddons,
      this.configStore,
      this.dependencies.settingsDirectory,
      this.logger,
    ).catch((error: unknown) =>
      this.logger.warn({ err: error }, "Could not finish removing Generative UI"),
    );
    try {
      await this.registerBundledAddons();
    } catch (error) {
      this.logger.error({ err: error }, "Failed to register bundled add-ons");
    }
    // A changed provider setting can change which accounts a usage source finds.
    this.configStore.onFieldChange("providers", () => this.usageSources.invalidateDiscovery());
    const config = this.configStore.get();
    // `pluginsEnabled` off stops third-party plugins only; see allowedByGlobalSwitch. Each
    // plugin's own `enabled` state still applies.
    this.globalStartsBlocked = false;
    const enabledRequired = Object.entries(config.plugins ?? {})
      .filter(([, source]) => source.enabled !== false && source.required === true)
      .map(([pluginId]) => pluginId)
      .sort((left, right) => left.localeCompare(right));
    await this.builtinPlugins.load(async (plugin) => {
      try {
        await this.runtime.startBuiltinPlugin?.(plugin);
        await this.publishProviderRegistrations(plugin.id, plugin.directory);
        this.publishUsageSources(plugin.id);
        this.publishTunnelProviders(plugin.id);
      } catch (error) {
        this.logger.error({ err: error, pluginId: plugin.id }, "Failed to start built-in plugin");
      }
    });
    let earlierPublished: Promise<unknown> = Promise.resolve();
    await Promise.all(
      Object.entries(config.plugins ?? {})
        .filter(([, source]) => source.enabled !== false)
        .map(async ([pluginId]) => {
          const publishTurn = earlierPublished;
          const starting = this.startConfigured(pluginId, publishTurn);
          earlierPublished = Promise.all([publishTurn, starting]);
          await starting;
          this.notify(pluginId);
        }),
    );
    if (enabledRequired.length > 0) {
      const running = new Set(this.runtime.catalog().map((plugin) => plugin.id));
      const failed = enabledRequired.filter((pluginId) => !running.has(pluginId));
      if (failed.length > 0) {
        const details = failed
          .map((pluginId) => `${pluginId} (${this.errors.get(pluginId) ?? "plugin did not start"})`)
          .join("; ");
        const recovery =
          failed.length === 1
            ? `amble plugin unrequire ${failed[0]} --offline`
            : "amble plugin unrequire <id> --offline";
        const message = `Required plugin${failed.length === 1 ? "" : "s"} failed to start: ${details}. Fix the plugin, or clear the required flag with "${recovery}" or in config.json.`;
        this.logger.fatal({ failedPlugins: failed }, message);
        await this.stopAllPlugins().catch(() => undefined);
        throw new Error(message);
      }
    }
    this.startupComplete = true;
    this.configStore.onFieldChange("pluginsEnabled", (value) => {
      this.handleGlobalSwitch(value !== false);
    });
    // The switch can be turned off while the plugins above are still starting.
    if (config.pluginsEnabled !== false && this.configStore.get().pluginsEnabled === false) {
      this.handleGlobalSwitch(false);
    }
    this.startupComplete = true;
  }

  /** Amble's own add-ons: a copy that ships with the app, or the add-on installer's folder. */
  private isAmbleAddon(pluginId: string, sourcePath: string): boolean {
    if (this.bundledAddonCopy(pluginId, sourcePath)) return true;
    const home = this.dependencies.home;
    return home !== undefined && releaseInstallVersion(sourcePath, home, pluginId) !== null;
  }

  /**
   * The per-computer switch stops third-party plugins. Built-in plugins never pass through it,
   * and a plugin the owner marked required stays on.
   */
  private allowedByGlobalSwitch(pluginId: string, sourcePath: string): boolean {
    return (
      this.configStore.get().pluginsEnabled !== false ||
      this.isEnabledRequired(pluginId) ||
      this.isAmbleAddon(pluginId, sourcePath)
    );
  }

  private handleGlobalSwitch(enabled: boolean): void {
    const thirdParty = Object.entries(this.configStore.get().plugins ?? {}).filter(
      ([pluginId, source]) =>
        !this.isAmbleAddon(pluginId, source.path) && !this.isEnabledRequired(pluginId),
    );
    if (!enabled) {
      const stopping = Promise.all(thirdParty.map(([pluginId]) => this.stopPlugin(pluginId)));
      for (const [pluginId] of thirdParty) this.notify(pluginId);
      void this.enqueue(async () => {
        await stopping;
      }).catch((error) => this.logger.error({ err: error }, "Failed to turn plugins off"));
      return;
    }
    void this.enqueue(async () => {
      const running = new Set(this.runtime.catalog().map((plugin) => plugin.id));
      for (const [pluginId] of thirdParty) {
        if (!running.has(pluginId)) await this.startConfigured(pluginId);
        this.notify(pluginId);
      }
    }).catch((error) => this.logger.error({ err: error }, "Failed to turn plugins on"));
  }

  /**
   * Formerly shipped add-ons (Amble Design, Video Editor) that were turned on when the installer
   * stopped carrying them and are not installed again. The client offers a one-click reinstall.
   */
  async listReinstallOffers(): Promise<string[]> {
    const home = this.dependencies.home;
    if (!home) return [];
    const configured = new Set(Object.keys(this.configStore.get().plugins ?? {}));
    return openReinstallOffers(home, configured).catch(() => []);
  }

  async listPlugins(): Promise<PluginListItem[]> {
    const config = this.configStore.get();
    const runtimeCatalog = this.runtime.catalog();
    const running = new Set(runtimeCatalog.map((plugin) => plugin.id));
    // Contribution kinds are live metadata: only a loaded plugin can prove what it
    // contributes. Old clients ignore these additive fields; old hosts omit them.
    const agentToolCounts = new Map(
      (this.runtime.getAgentTools?.() ?? []).map((extension) => [
        extension.id,
        extension.actions.length,
      ]),
    );
    const interfaceIds = new Set(
      runtimeCatalog.filter((plugin) => plugin.clientBundle.length > 0).map((plugin) => plugin.id),
    );
    const plugins = await Promise.all(
      Object.entries(config.plugins ?? {}).map(async ([id, source]) => {
        const enabled = source.enabled !== false;
        const kinds: NonNullable<PluginListItem["kinds"]> = [];
        if (agentToolCounts.has(id)) kinds.push("tool");
        if (interfaceIds.has(id)) kinds.push("interface");
        const agentToolCount = agentToolCounts.get(id);
        const item: PluginListItem = {
          id,
          path: source.path,
          enabled,
          required: source.required === true,
          status: resolvePluginStatus({
            enabled,
            allowed: this.allowedByGlobalSwitch(id, source.path),
            running: running.has(id),
          }),
          trusted: source.trusted || undefined,
        };
        if (kinds.length) item.kinds = kinds;
        if (agentToolCount) item.agentToolCount = agentToolCount;
        const manifest = await readPluginManifest(path.resolve(source.path)).catch(() => null);
        if (manifest) {
          item.category = manifest.category;
          item.name = manifest.name;
          item.description = manifest.description;
          item.icon = await readPluginListIcon(source.path, manifest.icon);
          item.media = manifest.media;
        }
        const entries = await resolveEntryPaths(path.resolve(source.path)).catch(() => null);
        if (entries?.server) item.connectedAccounts = this.connectedAccounts.has(id);
        item.installation = await this.managedSources
          ?.describe(id, source.path)
          .catch(() => undefined);
        if (!this.managedSources)
          item.installation = { identity: { kind: "directory", path: path.resolve(source.path) } };
        if (item.installation?.identity.kind === "git") {
          item.source = "git";
          item.remote = item.installation.identity.remote;
          item.commit = item.installation.currentRevision;
        }
        const addonVersion = await this.updatableAddonVersion(id, source.path);
        if (addonVersion) item.addonVersion = addonVersion;
        const error = this.errors.get(id);
        if (error && item.status === "failed") item.error = error;
        return item;
      }),
    );
    return plugins.sort((left, right) => left.id.localeCompare(right.id));
  }

  getLogs(pluginId: string): PluginLogEntry[] {
    if (!this.builtinPluginIds.has(pluginId)) {
      this.requireSource(pluginId);
    }
    return this.runtime.getLogs(pluginId);
  }

  catalog(): Array<ReturnType<PluginRuntime["catalog"]>[number] & { ambleOwned?: boolean }> {
    return this.runtime
      .catalog()
      .map((plugin) =>
        this.isAmbleOwned(plugin.id) ? Object.assign({}, plugin, { ambleOwned: true }) : plugin,
      );
  }

  /** Built in, shipped with the app, or installed by Amble's own add-on download. */
  private isAmbleOwned(pluginId: string): boolean {
    if (this.builtinPluginIds.has(pluginId)) return true;
    const source = this.configStore.get().plugins?.[pluginId];
    if (!source) return false;
    const home = this.dependencies.home;
    if (home && releaseInstallVersion(source.path, home, pluginId) !== null) return true;
    return this.bundledAddonCopy(pluginId, source.path) !== null;
  }

  getAgentTools(): ReturnType<PluginRuntime["getAgentTools"]> {
    const config = this.configStore.get();
    if (this.globalStartsBlocked) return [];
    return (this.runtime.getAgentTools?.() ?? []).filter((extension) => {
      const source = config.plugins?.[extension.id];
      return (
        source && source.enabled !== false && this.allowedByGlobalSwitch(extension.id, source.path)
      );
    });
  }

  isAgentToolCurrent(id: string, generation: string): boolean {
    const config = this.configStore.get();
    return (
      !this.globalStartsBlocked &&
      !!config.plugins?.[id] &&
      config.plugins[id]!.enabled !== false &&
      this.allowedByGlobalSwitch(id, config.plugins[id]!.path) &&
      this.runtime.isAgentToolCurrent?.(id, generation) === true
    );
  }

  async invokeAgentTool(
    id: string,
    action: string,
    generation: string,
    input: unknown,
  ): Promise<unknown> {
    if (!this.isAgentToolCurrent(id, generation) || !this.runtime.invokeAgentTool)
      throw new Error("EXTENSION_TOOL_UNAVAILABLE");
    const output = await this.runtime.invokeAgentTool(id, action, generation, input);
    if (!this.isAgentToolCurrent(id, generation)) throw new Error("EXTENSION_TOOL_CHANGED");
    return output;
  }

  private assertPluginIdNotReserved(pluginId: string): void {
    // "paseo/<panel>" names Amble's own panels to plugins.
    if (pluginId === "paseo") {
      throw new Error(`Plugin ID "${pluginId}" is reserved for Amble`);
    }
    if (this.builtinPluginIds.has(pluginId) || retiredBuiltinPlugins.includes(pluginId)) {
      throw new Error(`Plugin ID "${pluginId}" is reserved for a built-in plugin`);
    }
  }

  async installDirectory(input: { path: string; id?: string }): Promise<PluginListItem> {
    assertHostOperation(resolveHostDistribution(), "external-plugin");
    return this.enqueue(async () => {
      const directory = path.resolve(input.path);
      const manifest = await readPluginManifest(directory);
      assertPluginCompatibility({
        ...manifest,
        version: this.foundationVersion,
        runtime: "daemon",
        productVersion: this.daemonVersion,
        capabilities: this.extensionCapabilities(),
      });
      const pluginId = PluginIdSchema.parse(input.id ?? manifest.id);
      this.assertPluginIdNotReserved(pluginId);
      if (this.configStore.get().plugins?.[pluginId]) {
        throw new Error(
          `Plugin ID "${pluginId}" is already configured; choose another ID with --id`,
        );
      }
      // A new install starts without anything an earlier plugin of this name was allowed.
      await this.connectedAccounts.set(pluginId, false);
      await this.patchSource(pluginId, { source: "directory", path: directory, enabled: true });
      if (this.canPublish(pluginId)) await this.startConfigured(pluginId);
      this.notify(pluginId);
      const installed = await this.requireItem(pluginId);
      if (installed.status === "failed") {
        throw new Error(installed.error ?? `Plugin failed to start: ${pluginId}`);
      }
      return installed;
    });
  }

  async inspectDirectory(configuredPath: string): Promise<{ id: string }> {
    return readPluginManifest(path.resolve(configuredPath));
  }

  /**
   * Where an installed plugin's files are, or null when it is not configured. When the entry is
   * the copy of a bundled add-on that ships with the app, its stated version comes too, so an
   * official download can update it.
   */
  async addonSource(pluginId: string): Promise<{ path: string; bundledVersion?: string } | null> {
    const id = PluginIdSchema.parse(pluginId);
    const source = this.configStore.get().plugins?.[id];
    if (!source) return null;
    const bundled = this.bundledAddonCopy(id, source.path);
    const version = bundled ? await bundledAddonVersion(bundled.directory) : null;
    return version ? { path: source.path, bundledVersion: version } : { path: source.path };
  }

  private bundledAddonCopy(id: string, sourcePath: string) {
    return (
      this.dependencies.bundledAddons
        ?.list()
        .find((addon) => addon.id === id && samePluginPath(addon.directory, sourcePath)) ?? null
    );
  }

  /** The version an official add-on download could update from, for the plugin list. */
  private async updatableAddonVersion(id: string, sourcePath: string): Promise<string | null> {
    const home = this.dependencies.home;
    const released = home ? releaseInstallVersion(sourcePath, home, id) : null;
    if (released) return released;
    const bundled = this.bundledAddonCopy(id, sourcePath);
    return bundled ? bundledAddonVersion(bundled.directory) : null;
  }

  /**
   * Point an installed plugin at a newer copy of itself, keeping its enabled state and settings.
   * The add-on installer calls this only for its own earlier release install of the same add-on.
   * When the new copy fails to start, the previous copy is started again and the error is thrown.
   */
  async replaceAddonDirectory(input: { id: string; path: string }): Promise<PluginListItem> {
    assertHostOperation(resolveHostDistribution(), "external-plugin");
    return this.enqueue(async () => {
      const pluginId = PluginIdSchema.parse(input.id);
      const directory = path.resolve(input.path);
      const manifest = await readPluginManifest(directory);
      if (manifest.id !== pluginId) throw new Error(`Plugin manifest is for ${manifest.id}`);
      assertPluginCompatibility({
        ...manifest,
        version: this.foundationVersion,
        runtime: "daemon",
        productVersion: this.daemonVersion,
        capabilities: this.extensionCapabilities(),
      });
      const previous = this.requireSource(pluginId);
      const isRunning = this.runtime.catalog().some((plugin) => plugin.id === pluginId);
      if (previous.enabled !== false && this.canPublish(pluginId)) {
        await this.restart(async () => {
          if (isRunning) await this.stopPlugin(pluginId);
          try {
            await this.startExplicit(pluginId, directory);
          } catch (error) {
            this.errors.delete(pluginId);
            if (isRunning) await this.startExplicit(pluginId, previous.path).catch(() => undefined);
            this.notify(pluginId);
            throw error;
          }
        });
      }
      await this.patchSource(pluginId, (current) => ({ ...current, path: directory }));
      this.errors.delete(pluginId);
      this.notify(pluginId);
      return this.requireItem(pluginId);
    });
  }
  /** Static review of one actually installed source. No preparation, fetch, reload or execution. */
  async inspectInstalledConfiguration(pluginId: string, authorize: () => Promise<boolean>) {
    if (!(await authorize())) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
    const source = this.requireSource(pluginId);
    const selected = JSON.stringify(source);
    const current = async () =>
      (await authorize()) &&
      JSON.stringify(this.configStore.get().plugins?.[pluginId]) === selected;
    const result = await readInstalledPluginConfiguration(
      path.resolve(source.path),
      JSON.stringify({ pluginId, source }),
      current,
    );
    if (!(await current())) throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
    return result;
  }

  async installSource(input: {
    source: string;
    id?: string;
    ref?: string;
    /** `false` installs the plugin turned off; its owner turns it on. */
    enabled?: boolean;
  }): Promise<PluginListItem> {
    assertHostOperation(resolveHostDistribution(), "external-plugin");
    if (input.id) this.assertPluginIdNotReserved(input.id);
    const reference = parsePluginSourceReference(input.source);
    if (reference.kind === "directory") {
      const directory = path.resolve(expandTilde(reference.source));
      const info = await stat(directory).catch(() => null);
      if (!info?.isDirectory()) throw new Error(`Plugin directory does not exist: ${directory}`);
      if (input.ref) throw new Error("Plugin --ref is only valid for Git sources");
      if (input.enabled === false) throw new Error("A local plugin directory installs turned on");
      const pluginDirectory = resolveLocalPluginPath(directory, reference.pluginPath);
      return this.installDirectory({ path: pluginDirectory, id: input.id });
    }
    const managedSources = this.requireManagedSources();
    return this.enqueue(async () => {
      let candidate = await managedSources.prepareInstall({
        ...input,
        source: reference.source,
        pluginPath: reference.pluginPath,
      });
      let pluginId: string;
      try {
        await this.checkRequirements(candidate.directory);
        pluginId = PluginIdSchema.parse(input.id ?? candidate.defaultId);
        this.assertPluginIdNotReserved(pluginId);
        if (this.configStore.get().plugins?.[pluginId]) {
          throw new Error(
            `Plugin ID "${pluginId}" is already configured; choose another ID with --id`,
          );
        }
        await runPluginBuild(candidate.directory, candidate.build, this.logger);
        candidate = await managedSources.place(pluginId, candidate);
        await this.validateCandidate(candidate);
        await managedSources.verifyCandidate(pluginId, candidate);
      } catch (error) {
        await managedSources.discard(candidate);
        throw error;
      }
      const enabled = input.enabled !== false;
      await this.connectedAccounts.set(pluginId, false);
      await this.patchSource(pluginId, {
        source: "directory",
        path: candidate.directory,
        enabled,
      });
      try {
        if (enabled && this.canPublish(pluginId))
          await this.startExplicit(pluginId, candidate.directory);
        managedSources.commit(pluginId, candidate.record);
      } catch (error) {
        await this.stopPlugin(pluginId);
        await this.removeSource(pluginId);
        await managedSources.discard(candidate);
        this.errors.delete(pluginId);
        this.notify(pluginId);
        throw error;
      }
      this.notify(pluginId);
      return this.requireItem(pluginId);
    });
  }

  /**
   * What `installSource` would install, shown before the person trusts it. Nothing is built or run:
   * a Git or npm source is acquired into staging, its manifest read, and the staging discarded.
   * The returned pin is the exact Git commit or npm version to hand back to the install.
   */
  async previewInstall(input: { source: string; ref?: string }): Promise<PluginInstallPreview> {
    assertHostOperation(resolveHostDistribution(), "external-plugin");
    const reference = parsePluginSourceReference(input.source);
    const configured = (id: string) => Boolean(this.configStore.get().plugins?.[id]);
    if (reference.kind === "directory") {
      if (input.ref) throw new Error("Plugin --ref is only valid for Git sources");
      const directory = path.resolve(expandTilde(reference.source));
      const info = await stat(directory).catch(() => null);
      if (!info?.isDirectory()) throw new Error(`Plugin directory does not exist: ${directory}`);
      const pluginDirectory = resolveLocalPluginPath(directory, reference.pluginPath);
      await this.checkRequirements(pluginDirectory);
      const manifest = await readPluginManifest(pluginDirectory);
      return {
        id: manifest.id,
        ...(manifest.name ? { name: manifest.name } : {}),
        ...(manifest.description ? { description: manifest.description } : {}),
        kind: "directory",
        build: manifest.build ?? [],
        alreadyConfigured: configured(manifest.id),
      };
    }
    const preview = await this.requireManagedSources().previewInstall({
      source: reference.source,
      ref: input.ref,
      pluginPath: reference.pluginPath,
    });
    try {
      await this.checkRequirements(preview.candidate.directory);
    } finally {
      await this.requireManagedSources().discard(preview.candidate);
    }
    const { manifest } = preview;
    return {
      id: manifest.id,
      ...(manifest.name ? { name: manifest.name } : {}),
      ...(manifest.description ? { description: manifest.description } : {}),
      kind: preview.kind,
      // A registry install pins its own reviewed revision, so it takes no pin back.
      ...(preview.pin && !preview.candidate.record.registry ? { pin: preview.pin } : {}),
      build: manifest.build ?? [],
      alreadyConfigured: configured(manifest.id),
    };
  }

  /** Reads the default registry's directory. Not queued: it touches no local state. */
  listRegistry() {
    return this.requireManagedSources().listRegistry();
  }

  getRegistryPlugin(id: string) {
    return this.requireManagedSources().getRegistryPlugin(id);
  }

  async statusSources(pluginId?: string): Promise<PluginSourceStatusItem[]> {
    return this.enqueue(async () => {
      const sources = this.configStore.get().plugins ?? {};
      const selected = pluginId
        ? [[pluginId, this.requireSource(pluginId)] as const]
        : Object.entries(sources);
      const managedSources = this.requireManagedSources();
      const statuses: PluginSourceStatusItem[] = [];
      for (const [id, source] of selected) {
        statuses.push(await managedSources.status(id, source.path));
      }
      return statuses.sort((left, right) => left.id.localeCompare(right.id));
    });
  }

  // COMPAT(plugin-immediate-update): added in v0.8.0; remove after 2027-03-16 when clients use reviewed targets.
  async updateSources(_pluginId?: string): Promise<PluginSourceUpdateItem[]> {
    throw new Error("Update the client to review plugin updates before applying them.");
  }

  async previewUpdates(input: {
    pluginId?: string;
    target?: PluginUpdateSelection;
  }): Promise<PluginUpdatePreview[]> {
    if (input.target && !input.pluginId)
      throw new Error("An explicit update target requires one plugin ID");
    const sources = this.configStore.get().plugins ?? {};
    const ids = input.pluginId ? [input.pluginId] : Object.keys(sources).sort();
    return Promise.all(
      ids.map(async (id) => {
        try {
          return await this.requireManagedSources().preview(
            id,
            this.requireSource(id).path,
            input.target,
          );
        } catch (error) {
          return {
            id,
            outcome: "error" as const,
            links: [],
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );
  }

  async applyUpdates(proposals: PluginUpdateProposal[]): Promise<PluginUpdateResult[]> {
    return this.enqueue(async () => {
      const results: PluginUpdateResult[] = [];
      for (const proposal of proposals) {
        try {
          results.push(await this.updateSource(proposal));
        } catch (error) {
          results.push({
            id: proposal.id,
            outcome: "error",
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return results;
    });
  }

  /**
   * The owner's per-plugin "trusted" choice: a trusted registry plugin applies its reviewed update
   * pin by itself. Only the owner sets this; it never selects a version, it only skips the wait
   * for a person to press apply on a pin Amble has already reviewed.
   */
  async setPluginTrusted(pluginId: string, trusted: boolean): Promise<PluginListItem> {
    await this.patchSource(pluginId, (source) => {
      const { trusted: _previous, ...rest } = source;
      return trusted ? { ...rest, trusted: true } : rest;
    });
    this.heldAutoUpdates.delete(pluginId);
    this.notify(pluginId);
    return this.requireItem(pluginId);
  }

  /**
   * Applies reviewed registry pins for trusted plugins through the same preview and apply path a
   * person uses: the proposal carries the expected installed identity and the catalog's integrity
   * hash, the acquired artifact is compared against it, requirements and validation run before
   * activation, and a failed activation restores the previous version. A target that failed once
   * stays held until the pin moves again, so a bad release is not retried on every check. Plugins
   * installed from an explicit source, local directories and disabled plugins are never touched.
   */
  async applyTrustedUpdates(): Promise<PluginUpdateResult[]> {
    const sources = this.configStore.get().plugins ?? {};
    const trustedIds = Object.entries(sources)
      .filter(([, source]) => source.trusted === true && source.enabled !== false)
      .map(([id]) => id)
      .sort();
    const proposals: PluginUpdateProposal[] = [];
    for (const id of trustedIds) {
      const proposal = await this.pendingTrustedProposal(id);
      if (proposal) proposals.push(proposal);
    }
    if (proposals.length === 0) return [];
    const results = await this.applyUpdates(proposals);
    for (const result of results) {
      const proposal = proposals.find((candidate) => candidate.id === result.id);
      if (proposal) this.recordTrustedUpdate(result, proposal);
    }
    return results;
  }

  /** The reviewed registry pin waiting for this plugin, unless it already failed to apply. */
  private async pendingTrustedProposal(pluginId: string): Promise<PluginUpdateProposal | null> {
    const [preview] = await this.previewUpdates({ pluginId });
    if (preview?.outcome !== "update" || !preview.proposal) return null;
    const identity = preview.proposal.expected.identity;
    if (identity.kind === "directory" || !identity.registry) return null;
    const held = this.heldAutoUpdates.get(pluginId) === JSON.stringify(preview.proposal.target);
    return held ? null : preview.proposal;
  }

  private recordTrustedUpdate(result: PluginUpdateResult, proposal: PluginUpdateProposal): void {
    const { target } = proposal;
    if (result.outcome !== "updated") {
      this.heldAutoUpdates.set(result.id, JSON.stringify(target));
      this.logger.warn(
        { code: "PLUGIN_AUTO_UPDATE_HELD", pluginId: result.id, error: result.error },
        "A trusted plugin update did not apply; the previous version stays until the pin changes",
      );
      return;
    }
    this.heldAutoUpdates.delete(result.id);
    this.logger.info(
      {
        code: "PLUGIN_AUTO_UPDATED",
        pluginId: result.id,
        from: proposal.expected.revision,
        to: target.kind === "npm" ? target.version : target.commit,
        trusted: true,
      },
      "Amble updated a trusted plugin to its reviewed version",
    );
  }

  async reloadPlugin(pluginId: string): Promise<PluginListItem> {
    return this.enqueue(async () => {
      const source = this.requireEnabledSource(pluginId);
      if (!this.allowedByGlobalSwitch(pluginId, source.path)) {
        throw new Error("Plugins are globally disabled");
      }
      const required = source.required === true;
      if (required && this.runtime.validatePlugin) {
        await this.runtime.validatePlugin(source.path);
      }
      this.errors.delete(pluginId);
      await this.restart(
        async () => {
          await this.stopPlugin(pluginId);
          try {
            await this.startExplicit(pluginId, source.path);
          } catch (error) {
            if (await this.shouldFailClosedAfterRestartError(pluginId)) {
              this.reportRequiredPluginFailure(
                pluginId,
                error instanceof Error ? error.message : String(error),
              );
            }
            throw error;
          }
        },
        { required },
      );
      this.notify(pluginId);
      return this.requireItem(pluginId);
    });
  }

  async setPluginRequired(pluginId: string, required: boolean): Promise<PluginListItem> {
    return this.enqueue(async () => {
      const source = this.requireSource(pluginId);
      if (required) {
        if (source.enabled === false) {
          throw new Error(`Cannot mark disabled plugin "${pluginId}" as required; enable it first`);
        }
        const isRunning = this.runtime.catalog().some((plugin) => plugin.id === pluginId);
        if (!isRunning) {
          throw new Error(
            `Cannot mark failed plugin "${pluginId}" as required; fix and reload it first`,
          );
        }
        await this.patchSource(pluginId, (current) => {
          if (current.enabled === false) {
            throw new Error(
              `Cannot mark disabled plugin "${pluginId}" as required; enable it first`,
            );
          }
          return { ...current, required: true };
        });
        const stillRunning = this.runtime.catalog().some((plugin) => plugin.id === pluginId);
        if (!stillRunning && this.isEnabledRequired(pluginId) && !this.stopping) {
          this.reportRequiredPluginFailure(
            pluginId,
            this.errors.get(pluginId) ?? "Plugin exited while being marked as required",
          );
          throw new Error(
            `Required plugin "${pluginId}" exited while saving configuration; daemon is shutting down`,
          );
        }
      } else {
        await this.patchSource(pluginId, (current) => {
          const { required: _ignored, ...rest } = current;
          return rest;
        });
      }
      this.notify(pluginId);
      return this.requireItem(pluginId);
    });
  }

  async enablePlugin(pluginId: string): Promise<PluginListItem> {
    let required = false;
    await this.patchSource(pluginId, (source) => {
      required = source.required === true;
      return { ...source, enabled: true };
    });
    this.errors.delete(pluginId);
    const run = () =>
      this.enqueue(async () => {
        // Cancellation persistence uses the store queue, so it never waits behind a blocked start.
        await this.waitForPendingOperations(pluginId);
        const current = this.requireSource(pluginId);
        if (
          current.enabled !== false &&
          this.allowedByGlobalSwitch(pluginId, current.path) &&
          !this.isPluginRunning(pluginId)
        ) {
          try {
            await this.startExplicit(pluginId, current.path);
          } catch (error) {
            if (current.required === true) await this.rollbackRequiredEnable(pluginId);
            throw error;
          }
        }
        this.notify(pluginId);
        return this.requireItem(pluginId);
      });
    if (!required) return run();
    let item!: PluginListItem;
    await this.restart(
      async () => {
        item = await run();
      },
      { required: true },
    );
    return item;
  }

  async disablePlugin(pluginId: string): Promise<PluginListItem> {
    const operation = {
      kind: "disable",
      completion: this.patchSource(pluginId, (source) => {
        const { required: _ignored, ...rest } = source;
        return { ...rest, enabled: false };
      }),
    } as const;
    this.pendingOperations.set(pluginId, operation);
    try {
      await operation.completion;
    } finally {
      if (this.pendingOperations.get(pluginId) === operation)
        this.pendingOperations.delete(pluginId);
    }
    const stopping = this.stopPlugin(pluginId);
    return this.enqueue(async () => {
      await stopping;
      this.errors.delete(pluginId);
      this.notify(pluginId);
      return this.requireItem(pluginId);
    });
  }

  async removePlugin(pluginId: string): Promise<void> {
    const source = this.requireSource(pluginId);
    // A shipped add-on would be registered again, turned on, at the next start. Keeping the entry
    // turned off is what makes the person's choice last.
    if (this.bundledAddonCopy(pluginId, source.path)) {
      await this.disablePlugin(pluginId);
      return;
    }
    const operation = { kind: "remove", completion: this.removeSource(pluginId) } as const;
    this.pendingOperations.set(pluginId, operation);
    try {
      await operation.completion;
    } finally {
      if (this.pendingOperations.get(pluginId) === operation)
        this.pendingOperations.delete(pluginId);
    }
    const stopping = this.stopPlugin(pluginId);
    await this.enqueue(async () => {
      await stopping;
      this.runtime.clearLogs(pluginId);
      await this.connectedAccounts.set(pluginId, false);
      this.errors.delete(pluginId);
      this.notify(pluginId);
      await this.managedSources?.remove(pluginId);
      if (this.dependencies.settingsDirectory)
        await rm(path.join(this.dependencies.settingsDirectory, pluginId), {
          recursive: true,
          force: true,
        });
    });
  }

  /** Turned on and loaded right now. */
  isPluginRunning(pluginId: string): boolean {
    const source = this.configStore.get().plugins?.[pluginId];
    return (
      !this.globalStartsBlocked &&
      !!source &&
      source.enabled !== false &&
      this.runtime.catalog().some((plugin) => plugin.id === pluginId)
    );
  }

  /**
   * The owner's choice to let a plugin read connected accounts. The plugin process is told only
   * when it starts, so a change stops it at once and starts it again.
   */
  async setConnectedAccounts(pluginId: string, allowed: boolean): Promise<PluginListItem> {
    this.requireSource(pluginId);
    await this.start();
    if (this.connectedAccounts.has(pluginId) !== allowed) {
      await this.connectedAccounts.set(pluginId, allowed);
      const required = this.requireSource(pluginId).required === true;
      const restartPlugin = async () => {
        const stopping = this.stopPlugin(pluginId);
        await this.enqueue(async () => {
          await stopping;
          // A start that was already queued may have run in between.
          await this.stopPlugin(pluginId);
          this.errors.delete(pluginId);
          if (!this.canPublish(pluginId)) return;
          try {
            await this.startExplicit(pluginId, this.requireSource(pluginId).path);
          } catch (error) {
            if (await this.shouldFailClosedAfterRestartError(pluginId)) {
              this.reportRequiredPluginFailure(
                pluginId,
                error instanceof Error ? error.message : String(error),
              );
            }
            throw error;
          }
        });
      };
      await this.restart(restartPlugin, { required });
      this.notify(pluginId);
    }
    return this.requireItem(pluginId);
  }

  invokePluginRpc(pluginId: string, method: string, input: unknown): Promise<unknown> {
    return this.runtime.invoke(pluginId, method, input);
  }

  subscribePluginRpc(pluginId: string, method: string, input: unknown): PluginRuntimeSubscription {
    return this.runtime.startSubscription(pluginId, method, input);
  }

  async stopAllPlugins(): Promise<void> {
    this.stopping = true;
    this.globalStartsBlocked = true;
    const stopping = this.stopAll();
    await this.enqueue(async () => {
      await stopping;
      await this.stopAll();
    });
  }

  private async startConfigured(pluginId: string, publishTurn?: Promise<unknown>): Promise<void> {
    const source = this.configStore.get().plugins?.[pluginId];
    if (
      !source ||
      source.enabled === false ||
      !this.canPublish(pluginId) ||
      this.isPluginRunning(pluginId)
    )
      return;
    this.errors.delete(pluginId);
    try {
      await this.startPlugin(pluginId, source.path, publishTurn);
    } catch (error) {
      if (this.canPublish(pluginId)) this.recordFailure(pluginId, error);
    }
  }

  private async startExplicit(pluginId: string, sourcePath: string): Promise<void> {
    try {
      await this.startPlugin(pluginId, sourcePath);
    } catch (error) {
      if (this.canPublish(pluginId)) {
        this.recordFailure(pluginId, error);
        this.notify(pluginId);
      }
      throw error;
    }
  }

  private canPublish(pluginId: string): boolean {
    const config = this.configStore.get();
    return (
      !this.pendingOperations.has(pluginId) &&
      !this.globalStartsBlocked &&
      config.plugins?.[pluginId] !== undefined &&
      config.plugins[pluginId]!.enabled !== false &&
      this.allowedByGlobalSwitch(pluginId, config.plugins[pluginId]!.path)
    );
  }

  private async startPlugin(
    pluginId: string,
    sourcePath: string,
    publishTurn?: Promise<unknown>,
  ): Promise<void> {
    assertHostOperation(resolveHostDistribution(), "external-plugin");
    await this.runtime.startPlugin(pluginId, sourcePath, () => this.canPublish(pluginId));
    await publishTurn;
    try {
      await this.publishProviderRegistrations(pluginId, sourcePath);
      this.publishUsageSources(pluginId);
      this.publishTunnelProviders(pluginId);
    } catch (error) {
      try {
        this.removeProviderRegistrations(pluginId);
        this.removeUsageSources(pluginId);
        await this.removeTunnelProviders(pluginId);
      } finally {
        await this.runtime.stopPluginById(pluginId);
      }
      throw error;
    }
  }

  private async stopPlugin(pluginId: string): Promise<boolean> {
    this.removeProviderRegistrations(pluginId);
    this.removeUsageSources(pluginId);
    await this.removeTunnelProviders(pluginId);
    return this.runtime.stopPluginById(pluginId);
  }

  private async stopAll(): Promise<void> {
    for (const pluginId of this.providerIdsByPlugin.keys()) {
      this.removeProviderRegistrations(pluginId);
    }
    for (const pluginId of this.usageSourceIdsByPlugin.keys()) this.removeUsageSources(pluginId);
    await Promise.all(
      [...this.tunnelProviderIdsByPlugin.keys()].map((pluginId) =>
        this.removeTunnelProviders(pluginId),
      ),
    );
    await this.runtime.stopAll();
  }

  private buildTunnelProviders(pluginId: string): RegisteredTunnelProvider[] {
    const metadata = this.runtime.getTunnelProviderRegistrations?.(pluginId) ?? [];
    return metadata.map((provider) => {
      const entry: RegisteredTunnelProvider = {
        id: provider.id,
        pluginId,
        label: provider.label,
        description: provider.description,
        docsUrl: provider.docsUrl,
        status: (options) => {
          if (!this.runtime.getTunnelProviderStatus) {
            throw new Error("Plugin runtime cannot query tunnel provider status");
          }
          return this.runtime.getTunnelProviderStatus(pluginId, provider.id, options);
        },
        open: (exposureId, target, callbacks) => {
          if (!this.runtime.openTunnel) {
            throw new Error("Plugin runtime cannot open tunnels");
          }
          return this.runtime.openTunnel(pluginId, provider.id, exposureId, target, callbacks);
        },
      };
      return entry;
    });
  }

  private publishTunnelProviders(pluginId: string): void {
    if (!this.tunnelManager) return;
    const providers = this.buildTunnelProviders(pluginId);
    const registered: string[] = [];
    try {
      for (const provider of providers) {
        this.tunnelManager.registerProvider(provider);
        registered.push(provider.id);
      }
    } catch (error) {
      for (const id of registered) {
        void this.tunnelManager.unregisterProvider(id);
      }
      throw error;
    }
    if (registered.length > 0) {
      this.tunnelProviderIdsByPlugin.set(pluginId, registered);
    }
  }

  private async syncTunnelProviders(pluginId: string): Promise<void> {
    if (!this.tunnelManager) return;
    const providers = this.buildTunnelProviders(pluginId);
    await this.tunnelManager.syncPluginProviders(pluginId, providers);
    if (providers.length > 0) {
      this.tunnelProviderIdsByPlugin.set(
        pluginId,
        providers.map((provider) => provider.id),
      );
    } else {
      this.tunnelProviderIdsByPlugin.delete(pluginId);
    }
  }

  private async removeTunnelProviders(pluginId: string): Promise<void> {
    this.tunnelProviderIdsByPlugin.delete(pluginId);
    if (!this.tunnelManager) return;
    await this.tunnelManager.unregisterPlugin(pluginId);
  }

  /** Rejects a source naming a provider outside its plugin; true when the plugin owns that launch. */
  private assertUsageSourceProvider(
    pluginId: string,
    source: ReturnType<PluginRuntimePort["getUsageSourceRegistrations"]>[number],
  ): boolean {
    const isBuiltinProviderSource =
      source.provider !== undefined && BUILTIN_PROVIDER_ID_SET.has(source.provider);
    const pluginRegistersProvider =
      source.provider !== undefined &&
      Boolean(
        this.runtime
          .getProviderRegistrations?.(pluginId)
          .some((provider) => provider.id === source.provider),
      );
    if (
      source.provider &&
      !isBuiltinProviderSource &&
      !pluginRegistersProvider &&
      !this.builtinPluginIds.has(pluginId)
    ) {
      throw new Error(`Usage source ${source.id} references a provider outside plugin ${pluginId}`);
    }
    // Only built-in plugins or plugins that register the provider themselves own its
    // configured host launch (which may carry provider secrets such as broker tokens).
    return (
      source.provider !== undefined &&
      (pluginRegistersProvider || this.builtinPluginIds.has(pluginId))
    );
  }

  private publishUsageSources(pluginId: string): void {
    const metadata = this.runtime.getUsageSourceRegistrations(pluginId);
    const registered: string[] = [];
    try {
      for (const source of metadata) {
        const ownsProviderLaunch = this.assertUsageSourceProvider(pluginId, source);
        this.usageSources.register({
          id: source.id,
          resets:
            pluginId === "codex-usage-source" &&
            this.builtinPluginIds.has(pluginId) &&
            source.id === "codex"
              ? this.dependencies.usageResets
              : undefined,
          label: source.label,
          icon: source.icon,
          refresh: source.refresh,
          cacheTtlMs: source.cacheTtlMs,
          provider: ownsProviderLaunch ? source.provider : undefined,
          providers: source.providers ?? (source.provider ? [source.provider] : undefined),
          locatorEnvKeys: source.locatorEnvKeys,
          discover: async (scope) => {
            const launch =
              scope.kind === "global" && ownsProviderLaunch && source.provider
                ? await this.dependencies.usageAgents?.resolveLaunch?.(source.provider)
                : undefined;
            const scoped =
              scope.kind === "session" &&
              (!ownsProviderLaunch || source.provider !== scope.provider)
                ? {
                    kind: "session" as const,
                    provider: scope.provider,
                    model: scope.model,
                    env: scope.env,
                    ...(scope.offline ? { offline: true } : {}),
                  }
                : scope;
            const result = await this.runtime.discoverUsage(
              pluginId,
              source.id,
              scoped.kind === "global" && launch ? { ...scoped, launch } : scoped,
            );
            if (!Array.isArray(result))
              throw new Error(`Invalid usage discovery from ${source.id}`);
            return result;
          },
          identify:
            source.identify && this.runtime.identifyUsage
              ? async (input) => {
                  const result = await this.runtime.identifyUsage!(pluginId, source.id, input);
                  return result === null
                    ? null
                    : z.object({ key: z.string(), label: z.string().optional() }).parse(result);
                }
              : undefined,
          fetch: (input) => {
            return this.runtime.fetchUsage(pluginId, source.id, input);
          },
        });
        registered.push(source.id);
      }
    } catch (error) {
      for (const id of registered) this.usageSources.unregister(id);
      throw error;
    }
    this.usageSourceIdsByPlugin.set(pluginId, registered);
  }

  private removeUsageSources(pluginId: string): void {
    for (const id of this.usageSourceIdsByPlugin.get(pluginId) ?? [])
      this.usageSources.unregister(id);
    this.usageSourceIdsByPlugin.delete(pluginId);
  }

  private async publishProviderRegistrations(
    pluginId: string,
    pluginDirectory: string,
  ): Promise<void> {
    const metadata = this.runtime.getProviderRegistrations?.(pluginId) ?? [];
    for (const provider of metadata) {
      if (
        BUILTIN_PROVIDER_ID_SET.has(provider.id) &&
        featureForProvider(this.migratedFeatures, provider.id)?.pluginId !== pluginId
      ) {
        throw new Error(`Plugin ${pluginId} cannot register builtin provider ID "${provider.id}"`);
      }
      if (this.providers.has(provider.id)) {
        throw new Error(`Plugin ${pluginId} cannot register provider ID "${provider.id}" twice`);
      }
    }
    const registrations = await Promise.all(
      metadata.map((provider) =>
        this.workerProviderRegistration(pluginId, pluginDirectory, provider),
      ),
    );
    const ids = registrations.map((provider) => provider.id);
    const delegated = this.publishLegacyDelegates(pluginId);
    for (const provider of registrations) {
      this.providers.set(provider.id, {
        ...provider,
      });
    }
    if (ids.length > 0) this.providerIdsByPlugin.set(pluginId, ids);
    // Answering a previous-release request changes what the host advertises, with or without a
    // provider, so subscribers (which republish server_info) hear about it either way.
    if (ids.length > 0 || delegated) this.notifyProviderRegistrations();
  }

  /** Returns whether the plugin now answers any previous-release request. */
  private publishLegacyDelegates(pluginId: string): boolean {
    const requested = this.runtime.getLegacyMessages?.(pluginId) ?? [];
    for (const type of requested) {
      const feature = featureForLegacyMessage(this.migratedFeatures, type);
      if (feature?.pluginId !== pluginId) {
        throw new Error(`Plugin ${pluginId} cannot answer request type "${type}"`);
      }
    }
    for (const type of requested) this.legacyDelegates.set(type, pluginId);
    if (requested.length > 0) this.legacyTypesByPlugin.set(pluginId, requested);
    return requested.length > 0;
  }

  private removeLegacyDelegates(pluginId: string): boolean {
    const types = this.legacyTypesByPlugin.get(pluginId) ?? [];
    for (const type of types) {
      if (this.legacyDelegates.get(type) === pluginId) this.legacyDelegates.delete(type);
    }
    this.legacyTypesByPlugin.delete(pluginId);
    return types.length > 0;
  }

  private async workerProviderRegistration(
    pluginId: string,
    pluginDirectory: string,
    provider: PluginProviderMetadata,
  ): Promise<HostedProviderRegistration> {
    const registration: Omit<ProviderRegistration, "command" | "instance"> = {
      id: provider.id,
      label: provider.label,
      description: provider.description,
      docsUrl: provider.docsUrl,
      launchWrap: provider.launchWrap,
      requiresConfiguration: provider.requiresConfiguration,
      catalogRefresh: provider.catalogRefresh,
      status: provider.hasStatus
        ? (request) => {
            if (!this.runtime.getProviderStatus)
              throw new Error("Plugin runtime cannot resolve provider status");
            return this.runtime.getProviderStatus(pluginId, provider.id, request);
          }
        : undefined,
      getCatalogCacheKey: provider.hasCatalogCacheKey
        ? (options) => {
            if (!this.runtime.getProviderCatalogCacheKey)
              throw new Error("Plugin runtime cannot resolve catalogue keys");
            return this.runtime.getProviderCatalogCacheKey(pluginId, provider.id, options);
          }
        : undefined,
      installation: provider.installation
        ? this.providerInstallation(pluginId, provider.id, provider.installation)
        : undefined,
      icon: provider.iconPath
        ? await readPluginProviderIcon(pluginDirectory, provider.iconPath)
        : undefined,
      connect: (request) => this.runtime.connectProvider(pluginId, provider.id, request),
      derive: provider.derive
        ? {
            from: provider.derive.from as DerivableAdapter,
            resolve: () => {
              if (!this.runtime.resolveProviderDerivation)
                throw new Error("Plugin runtime cannot resolve provider derivations");
              return this.runtime.resolveProviderDerivation(pluginId, provider.id);
            },
          }
        : undefined,
    };
    if (!provider.instance) return { ...registration, command: provider.command };
    return {
      ...registration,
      command: provider.command,
      workerInstance: {
        metadata: provider.instance,
        call: (request) => {
          if (!this.runtime.callProviderInstance)
            throw new Error("Plugin runtime cannot run provider instance hooks");
          return this.runtime.callProviderInstance(pluginId, provider.id, request);
        },
      },
    };
  }

  private providerInstallation(
    pluginId: string,
    providerId: string,
    metadata: PluginProviderInstallationMetadata,
  ): ProviderInstallation {
    return {
      installUrl: metadata.installUrl,
      updateUrl: metadata.updateUrl,
      inspect: metadata.hasInspect
        ? (context) => {
            if (!this.runtime.inspectProviderInstallation)
              throw new Error("Plugin runtime cannot inspect provider installations");
            return this.runtime.inspectProviderInstallation(pluginId, providerId, context);
          }
        : undefined,
      checkForUpdates: metadata.hasCheckForUpdates
        ? (context) => {
            if (!this.runtime.checkProviderUpdates)
              throw new Error("Plugin runtime cannot check provider updates");
            return this.runtime.checkProviderUpdates(pluginId, providerId, context);
          }
        : undefined,
      update: metadata.hasUpdate
        ? (context) => {
            if (!this.runtime.updateProvider)
              throw new Error("Plugin runtime cannot update providers");
            return this.runtime.updateProvider(pluginId, providerId, context);
          }
        : undefined,
    };
  }

  private removeProviderRegistrations(pluginId: string): void {
    const hadDelegates = this.removeLegacyDelegates(pluginId);
    const ids = this.providerIdsByPlugin.get(pluginId);
    if (ids) {
      this.providerIdsByPlugin.delete(pluginId);
      for (const id of ids) this.providers.delete(id);
    }
    if (ids || hadDelegates) this.notifyProviderRegistrations();
  }

  private notifyProviderRegistrations(): void {
    this.usageSources.invalidateDiscovery();
    for (const listener of this.providerListeners) listener();
  }

  private async waitForRequiredPluginsReady(): Promise<void> {
    while (this.requiredRestarts.size > 0) await Promise.all(this.requiredRestarts);
    if (this.requiredFailureReported) {
      throw new Error("A required plugin failed; daemon is shutting down");
    }
  }

  private async restart(
    run: () => Promise<void>,
    options: { required?: boolean } = {},
  ): Promise<void> {
    const restart = run();
    const settled = restart.catch(() => {});
    this.restarts.add(settled);
    if (options.required) this.requiredRestarts.add(settled);
    try {
      await restart;
    } finally {
      this.restarts.delete(settled);
      if (options.required) this.requiredRestarts.delete(settled);
    }
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.lifecycle.then(operation, operation);
    this.lifecycle = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private recordFailure(pluginId: string, error: unknown): void {
    this.errors.set(pluginId, error instanceof Error ? error.message : String(error));
  }

  extensionCapabilities(): readonly string[] {
    return this.dependencies.settingsDirectory
      ? [
          "teams-storage-v1",
          "context-links-v1",
          "teams-people-v1",
          "plugin-dictation-audio-v1",
          "terminal-appearance-v1",
          "chords-v1",
          "host-sidebar-settings-v1",
        ]
      : [];
  }

  private async checkRequirements(directory: string): Promise<void> {
    const manifest = await readPluginManifest(directory);
    assertPluginCompatibility({
      ...manifest,
      version: this.foundationVersion,
      runtime: "daemon",
      productVersion: this.daemonVersion,
      capabilities: this.extensionCapabilities(),
    });
  }

  /** Reviewed targets that failed to apply automatically, by plugin, until the pin moves. */
  private readonly heldAutoUpdates = new Map<string, string>();

  private async updateSource(proposal: PluginUpdateProposal): Promise<PluginUpdateResult> {
    const pluginId = proposal.id;
    const managedSources = this.requireManagedSources();
    const source = this.requireSource(pluginId);
    let candidate = await managedSources.prepareUpdate(proposal, source.path);
    try {
      await this.checkRequirements(candidate.directory);
      await runPluginBuild(candidate.directory, candidate.build, this.logger);
      candidate = await managedSources.place(pluginId, candidate);
      await this.validateCandidate(candidate);
      await managedSources.verifyCandidate(pluginId, candidate, proposal.target);
      await managedSources.assertCurrent(proposal, this.requireSource(pluginId).path);
    } catch (error) {
      await managedSources.discard(candidate);
      throw error;
    }

    const current = this.requireSource(pluginId);
    const isRunning = this.runtime.catalog().some((plugin) => plugin.id === pluginId);
    const shouldActivate =
      current.enabled !== false && this.allowedByGlobalSwitch(pluginId, current.path);
    await this.restart(
      async () => {
        if (shouldActivate && isRunning) await this.stopPlugin(pluginId);
        try {
          if (shouldActivate) await this.startExplicit(pluginId, candidate.directory);
          if (!this.configStore.get().plugins?.[pluginId])
            throw new Error(`Plugin is no longer configured: ${pluginId}`);
          await this.patchSource(pluginId, (currentSource) => ({
            ...currentSource,
            path: candidate.directory,
          }));
        } catch (error) {
          try {
            if (shouldActivate) await this.stopPlugin(pluginId);
            await this.waitForPendingOperations(pluginId);
            try {
              this.errors.delete(pluginId);
              if (isRunning && this.canPublish(pluginId))
                await this.startExplicit(pluginId, source.path);
            } finally {
              await managedSources.discard(candidate);
            }
          } catch (recoveryError) {
            if (await this.shouldFailClosedAfterRestartError(pluginId)) {
              this.reportRequiredPluginFailure(
                pluginId,
                recoveryError instanceof Error ? recoveryError.message : String(recoveryError),
              );
            }
            throw new Error(
              `Update failed: ${error instanceof Error ? error.message : String(error)}; restoring previous plugin also failed: ${recoveryError instanceof Error ? recoveryError.message : String(recoveryError)}`,
              { cause: recoveryError },
            );
          } finally {
            this.notify(pluginId);
          }
          if (
            !this.runtime.catalog().some((plugin) => plugin.id === pluginId) &&
            (await this.shouldFailClosedAfterRestartError(pluginId))
          ) {
            this.reportRequiredPluginFailure(
              pluginId,
              error instanceof Error ? error.message : String(error),
            );
          }
          throw error;
        }
      },
      { required: current.required === true },
    );
    this.errors.delete(pluginId);
    this.notify(pluginId);
    let warning: string | undefined;
    try {
      await managedSources.removeVersion(pluginId, source.path);
    } catch (error) {
      warning = `Plugin updated, but previous installation cleanup failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    return {
      id: pluginId,
      outcome: "updated",
      plugin: await this.requireItem(pluginId),
      ...(warning ? { warning } : {}),
    };
  }

  private validateCandidate(candidate: ManagedPluginCandidate): Promise<void> {
    if (!this.runtime.validatePlugin) {
      throw new Error("Plugin runtime cannot validate managed sources");
    }
    return this.runtime.validatePlugin(candidate.directory);
  }

  private requireManagedSources(): ManagedPluginSources {
    assertHostOperation(resolveHostDistribution(), "external-plugin");
    if (!this.managedSources) throw new Error("Plugin source management is unavailable");
    return this.managedSources;
  }

  private requireSource(pluginId: string): PluginSource {
    PluginIdSchema.parse(pluginId);
    const source = this.configStore.get().plugins?.[pluginId];
    if (!source) throw new Error(`Plugin is not configured: ${pluginId}`);
    return source;
  }

  private requireEnabledSource(pluginId: string): PluginSource {
    const source = this.requireSource(pluginId);
    if (source.enabled === false) throw new Error(`Plugin is disabled: ${pluginId}`);
    return source;
  }

  private async patchSource(
    pluginId: string,
    update: PluginSource | ((source: PluginSource) => PluginSource),
  ): Promise<void> {
    await this.configStore.patch((current) => {
      const source = current.plugins?.[pluginId];
      if (typeof update === "function" && !source)
        throw new Error(`Plugin is not configured: ${pluginId}`);
      return {
        plugins: {
          ...current.plugins,
          [pluginId]: typeof update === "function" ? update(source!) : update,
        },
      };
    });
  }

  private async removeSource(pluginId: string): Promise<void> {
    await this.configStore.patch((current) => {
      const sources = { ...current.plugins };
      delete sources[pluginId];
      return { plugins: sources };
    });
  }

  private async requireItem(pluginId: string): Promise<PluginListItem> {
    const item = (await this.listPlugins()).find((plugin) => plugin.id === pluginId);
    if (!item) throw new Error(`Plugin is not configured: ${pluginId}`);
    return item;
  }

  private notify(pluginId: string): void {
    for (const listener of this.listeners) listener(pluginId);
  }

  private isEnabledRequired(pluginId: string): boolean {
    const source = this.configStore.get().plugins?.[pluginId];
    return source !== undefined && source.enabled !== false && source.required === true;
  }

  private async rollbackRequiredEnable(pluginId: string): Promise<void> {
    try {
      await this.patchSource(pluginId, (source) => ({ ...source, enabled: false }));
    } catch (rollbackError) {
      if (await this.shouldFailClosedAfterRestartError(pluginId)) {
        this.reportRequiredPluginFailure(
          pluginId,
          rollbackError instanceof Error ? rollbackError.message : String(rollbackError),
        );
      }
    }
  }

  private async waitForPendingOperations(pluginId: string): Promise<void> {
    while (true) {
      const pending = this.pendingOperations.get(pluginId);
      if (!pending) break;
      await pending.completion.catch(() => {});
      if (this.pendingOperations.get(pluginId) === pending) break;
    }
  }

  private async shouldFailClosedAfterRestartError(pluginId: string): Promise<boolean> {
    await this.waitForPendingOperations(pluginId);
    return !this.stopping && this.isEnabledRequired(pluginId) && !this.globalStartsBlocked;
  }

  private reportRequiredPluginFailure(pluginId: string, reason: string): void {
    if (this.requiredFailureReported) return;
    this.requiredFailureReported = true;
    this.logger.fatal(
      { pluginId, reason },
      "Required plugin stopped unexpectedly; triggering fail-closed daemon shutdown",
    );
    this.dependencies.onRequiredPluginFailure?.({ pluginId, reason });
  }
}

function resolveLocalPluginPath(directory: string, pluginPath: string | undefined): string {
  if (!pluginPath) return directory;
  if (path.isAbsolute(pluginPath)) throw new Error("Plugin path must be relative to the source");
  const pluginDirectory = path.resolve(directory, pluginPath);
  const relative = path.relative(directory, pluginDirectory);
  const escapesSource =
    relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (escapesSource) throw new Error("Plugin path must stay inside the source directory");
  return pluginDirectory;
}
import {
  assertHostOperation,
  resolveHostDistribution,
} from "../../features/host-presence/host-distribution/index.js";
