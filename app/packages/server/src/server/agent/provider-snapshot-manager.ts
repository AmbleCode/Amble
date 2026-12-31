// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";
import { providerAccountSharingPolicy } from "../../features/models/model-lending/index.js";
import { geminiCliIdentity, isGeminiCommand } from "./providers/gemini/index.js";
import {
  RemoteModelBroker,
  type RemoteTerminalHost,
  type RemoteContextStore,
  type RemoteContextAuthority,
} from "../../features/models/remote-models/index.js";
import type { RemoteModelInput, RemoteModelOutput } from "@getpaseo/protocol/remote-models";
import { normalizeAgentModelCatalog, type ProviderOptions } from "@getpaseo/protocol/agent-types";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import {
  copySignedIn,
  refreshCopySignIn,
  subscriptionCopy,
} from "../../features/providers/provider-copies/index.js";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

import type { Logger } from "pino";
import type { ProviderInstanceHooks } from "@getpaseo/plugin/server/provider";
import type { UsageScope } from "@getpaseo/plugin/server/usage";
import pLimit, { type LimitFunction } from "p-limit";

import { invalidateExecutableCache } from "../../executable-resolution/executable-resolution.js";
import { expandTilde } from "../../utils/path.js";
import { withTimeout } from "../../utils/promise-timeout.js";
import {
  checkClientAvailability,
  filterSelectableAgentModels,
  type AgentClient,
  type AgentCreateConfigParent,
  type AgentMode,
  type AgentModelDefinition,
  type AgentOptionControl,
  type AgentProvider,
  type AgentSessionConfig,
  type FetchCatalogOptions,
  type ProviderSnapshotEntry,
  type ProviderCatalog as AgentProviderCatalog,
  type ProviderRefreshContext,
  type ProviderUsageEnvironment,
} from "./agent-sdk-types.js";
import {
  classifyModePrivilege,
  isDefaultAgentCreateConfigUnattended,
  mergeAgentModeMetadata,
  type AgentModePrivilege,
} from "./create-agent-mode.js";
import { ProviderCatalogCache } from "./provider-catalog-cache.js";
import {
  raceProviderRefreshAbort,
  runProviderRefreshWithDeadline,
} from "./provider-refresh-deadline.js";
import type { ManagedAgent } from "./agent-manager.js";

import type { WorkspaceGitService } from "../workspace-git-service.js";
import type { ManagedProcessRegistry } from "../managed-processes/managed-processes.js";
import type { OpenCodeBridge } from "./providers/opencode/bridge.js";
import type { StoreInProcessRuntime } from "./providers/store-in-process/index.js";
import {
  buildProviderUsageLaunch,
  createProviderEnv,
  type AgentProviderRuntimeSettingsMap,
  type ProviderOverride,
} from "./provider-launch-config.js";
import {
  buildProviderRegistry,
  shutdownAgentClients,
  type ProviderDefinition,
} from "./provider-registry.js";
import { BUILTIN_PROVIDER_IDS } from "@getpaseo/protocol/provider-manifest";
import {
  featureForProvider,
  MIGRATED_FEATURES,
  type MigratedFeature,
} from "../plugins/migrated-features.js";
import { claudeCliIdentity } from "./providers/claude/index.js";
import { copilotCliIdentity } from "./providers/copilot/index.js";
import { piCliIdentity } from "./providers/pi/index.js";
import { openCodeCliIdentity, resolveOpenCodeProfileIconSvg } from "./providers/opencode/index.js";
import { ompCliIdentity } from "./providers/omp/index.js";
import { codexCliIdentity } from "./providers/codex/index.js";
import type { ProviderInstanceSettingsSnapshot } from "@getpaseo/protocol/provider-config";
import { applyMutableProviderConfigToOverrides } from "../daemon-config-store.js";
import {
  formatProviderDiagnostic,
  formatProviderDiagnosticError,
} from "./providers/diagnostic-utils.js";
import type { MutableDaemonConfig } from "../daemon-config-store.js";
import type { HubExecutionAgentValidationIssue } from "@getpaseo/protocol/messages";
import {
  type AgentConfigurationValidationInput,
  validateAgentConfigurationAgainstProvider,
} from "./agent-configuration-validator.js";
import { PluginAgentClientRegistry, type HostedProviderRegistration } from "./plugin-provider.js";
import {
  InstallationCheckTimeoutError,
  runInstallationCheck,
} from "./provider-installation-check.js";
import {
  INSTALLATION_CHECK_TIMEOUT_CAP_MS,
  InstallationCheckCache,
  type InstallationCheckCacheOptions,
  type InstallationOutcome,
} from "./provider-installation-check-cache.js";
import { convertLegacyClaudeUltracode, resolveAdapter } from "./option-controls.js";
import {
  removeSavedInstance,
  type ProviderInstancePort,
  type ProviderInstanceStorage,
} from "./provider-instances/index.js";
import { LatestReading } from "./latest-reading.js";
import { ProviderInstallations } from "./provider-installation/provider-installations.js";
import {
  ProviderRefreshSchedule,
  systemProviderRefreshTimers,
  type ProviderRefreshTimers,
} from "./provider-refresh-schedule.js";

type TargetUsageScope = Extract<UsageScope, { kind: "session" }>;
interface TargetUsageScopeCacheEntry {
  at: number;
  scope: Promise<TargetUsageScope>;
}

const DEFAULT_REFRESH_TIMEOUT_MS = 120_000;
const MAX_REFRESH_TIMEOUT_MS = 2_147_483_647;
const DEFAULT_DIAGNOSTIC_TIMEOUT_MS = 120_000;
const USAGE_PROVIDER_ACTIVITY_TIMEOUT_MS = 5_000;
const USAGE_PROVIDER_ACTIVITY_TTL_MS = 300_000;
const PROVIDER_REFRESH_DEADLINE_ENV = "PASEO_PROVIDER_REFRESH_TIMEOUT_MS";
/** How long shutdown waits for aborted probes; a provider ignoring the abort must not hang it. */
const PROBE_SHUTDOWN_GRACE_MS = 10_000;

function checkSetupInstallation(client: AgentClient): Promise<boolean> {
  return client.checkInstallation ? client.checkInstallation() : client.isAvailable();
}

function localEndpointKey(params: Record<string, unknown> | undefined): string | undefined {
  const localModel = params?.localModel;
  if (!localModel || typeof localModel !== "object") return undefined;
  const connection = (localModel as { connection?: unknown }).connection;
  if (!connection || typeof connection !== "object") return undefined;
  const address = (connection as { address?: unknown }).address;
  if (typeof address !== "string") return undefined;
  try {
    return createHash("sha256").update(new URL(address.trim()).href).digest("hex").slice(0, 24);
  } catch {
    return undefined;
  }
}
/**
 * How long a refresh waits on one workspace directory check. A stalled network or FUSE mount
 * keeps its target rather than holding up every other workspace's refresh.
 */
const WORKSPACE_DIRECTORY_CHECK_TIMEOUT_MS = 1_000;
export const GLOBAL_PROVIDER_SNAPSHOT_KEY = "paseo:global";

function validRefreshDeadline(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_REFRESH_TIMEOUT_MS
    ? value
    : undefined;
}

function providerRefreshDeadline(configured: number | undefined): number {
  const explicit = validRefreshDeadline(configured);
  if (explicit !== undefined) return explicit;
  return (
    validRefreshDeadline(Number(process.env[PROVIDER_REFRESH_DEADLINE_ENV])) ??
    DEFAULT_REFRESH_TIMEOUT_MS
  );
}

function resolveDiagnosticTimeoutMs(option: number | undefined, refreshTimeoutMs: number): number {
  if (typeof option === "number" && Number.isFinite(option) && option > 0) {
    return option;
  }
  return Math.max(refreshTimeoutMs, DEFAULT_DIAGNOSTIC_TIMEOUT_MS);
}

function omitProviderOverrides(
  overrides: Record<string, ProviderOverride> | undefined,
  providers: readonly string[],
): Record<string, ProviderOverride> | undefined {
  if (!overrides || providers.length === 0) return overrides;
  const nextOverrides = { ...overrides };
  for (const provider of providers) delete nextOverrides[provider];
  return Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined;
}

/** Published values are shared read-only; provider-owned data is detached at publication. */
export interface ProviderSnapshotRecord {
  readonly entry: ProviderSnapshotEntry;
  readonly contentHash: string;
}

export interface ProviderSnapshot {
  readonly cwd: string;
  readonly records: readonly ProviderSnapshotRecord[];
}

export interface ProviderSnapshotTransition {
  readonly previous: ProviderSnapshot;
  readonly current: ProviderSnapshot;
}

type ProviderSnapshotChangeListener = (transition: ProviderSnapshotTransition) => void;

export interface ProviderSnapshotManagerOptions {
  storeInProcessRuntime?: StoreInProcessRuntime;
  openCodeAccountRoot?: string;
  ompAccountRoot?: string;
  copilotAccountRoot?: string;
  codexAccountRoot?: string;
  claudeAccountRoot?: string;
  ambleHome?: string;
  logger: Logger;
  remoteTerminalHost?: RemoteTerminalHost;
  remoteContextStore?: RemoteContextStore;
  remoteContextAuthority?: RemoteContextAuthority;
  runtimeSettings?: AgentProviderRuntimeSettingsMap;
  providerOverrides?: Record<string, ProviderOverride>;
  removedProviders?: readonly string[];
  workspaceGitService?: Pick<WorkspaceGitService, "resolveRepoRoot">;
  managedProcesses?: ManagedProcessRegistry;
  isDev?: boolean;
  extraClients?: Partial<Record<AgentProvider, AgentClient>>;
  refreshTimeoutMs?: number;
  diagnosticTimeoutMs?: number;
  statWorkspaceDirectory?: (cwd: string) => Promise<unknown>;
  openCodeBridge?: OpenCodeBridge;
  /** Defaults to the host table of features handed to plugins. */
  migratedFeatures?: readonly MigratedFeature[];
  /** Overrides for the remembered installation answers (tests). */
  installationCache?: InstallationCheckCacheOptions;
  /** Where provider instances keep their directories and secrets; without it they cannot be configured. */
  instanceStorage?: ProviderInstanceStorage;
  /** Instance hooks of built-in providers, by provider id. */
  builtinInstanceHooks?: Record<string, ProviderInstanceHooks>;
  /** Optional path to persist non-background provider catalogs across daemon restarts. */
  catalogCachePath?: string;
  /** Refreshes enabled providers in the background; omitted, catalogues refresh only on request. */
  backgroundRefresh?: ProviderBackgroundRefreshOptions;
}

export interface ProviderBackgroundRefreshOptions {
  intervalMs: number;
  timers?: ProviderRefreshTimers;
}

/**
 * Why a catalogue is probed although it may hold a result. A background refresh joins discovery
 * in flight and publishes only a changed catalogue; a failure keeps a ready one.
 */
type RefreshReason = "manual" | "background";

interface ProviderSnapshotRefreshOptions {
  cwd: string;
  providers?: AgentProvider[];
}

interface ProviderSnapshotWarmUpOptions {
  cwd?: string | null;
  providers?: AgentProvider[];
}

interface ProviderSnapshotReadOptions {
  cwd?: string | null;
  providers?: AgentProvider[];
  wait?: boolean;
}

interface ApplyMutableProviderConfigOptions {
  removeProviders?: readonly string[];
  replace?: boolean;
}

export interface PreparedMutableProviderConfig {
  agentManagerState: AgentManagerProviderState;
  commit(): void;
}

interface ProviderSnapshotProviderOptions {
  cwd?: string | null;
  provider: AgentProvider;
  wait?: boolean;
}

export interface ResolveProviderCreateConfigOptions {
  /** Host-only mode selection using the same catalogue that validates creation. */
  selectMode?: (modes: readonly AgentMode[]) => string | undefined;
  cwd?: string | null;
  provider: AgentProvider;
  requestedMode: string | undefined;
  providerOptions: ProviderOptions | undefined;
  parent: ManagedAgent | null;
  unattended: boolean;
}

export interface ResolvedProviderCreateConfig {
  modeId: string | undefined;
  providerOptions: ProviderOptions | undefined;
}

interface ResolveDefaultModelOptions {
  provider: AgentProvider;
  requestedModel?: string | null;
  cwd?: string;
}

export interface ProviderDiagnosticResult {
  provider: AgentProvider;
  diagnostic: string;
}

export interface AgentManagerProviderState {
  providerDefinitions: Partial<
    Record<
      AgentProvider,
      Pick<
        ProviderDefinition,
        | "enabled"
        | "derivedFromProviderId"
        | "nativeSessionStoreKey"
        | "validateOptions"
        | "applyOptions"
      > & {
        label?: string;
        directKeySource?: string;
        cliAccountSource?: NativeAccountProvider;
        cliAccountService?: string;
        cliAccountKey?: string;
        isRemoteModel?: boolean;
        supportsHarnessExperiments?: boolean;
      }
    >
  >;
  clients: Partial<Record<AgentProvider, AgentClient>>;
  retiredProviders?: readonly AgentProvider[];
}

/** A manual refresh forces the provider and publishes failures; a background one never weakens it. */
function strongerRefresh(
  first: RefreshReason | undefined,
  second: RefreshReason | undefined,
): RefreshReason | undefined {
  return first === "manual" || second === "manual" ? "manual" : (first ?? second);
}

interface ProviderLoadOptions {
  snapshotCwd: string;
  providers: AgentProvider[];
  catalogScope: ProviderCatalogScope;
  refresh?: RefreshReason;
  retryError?: boolean;
}
interface CatalogBinding {
  key?: string;
  failure?: ProviderSnapshotRecord;
  /** Refresh intent survives reads that supersede an unfinished key lookup. */
  refresh?: RefreshReason;
  retryError?: boolean;
  promise: Promise<void>;
}

interface ProviderCatalog {
  result?: ProviderSnapshotRecord;
  stale?: RefreshReason;
  load?: Promise<void>;
}

interface RegistryGeneration {
  definitions: Record<AgentProvider, ProviderDefinition>;
  order: readonly AgentProvider[];
  providerStates: ReadonlyMap<
    AgentProvider,
    { initial: ProviderSnapshotRecord; discoveryLimit: LimitFunction }
  >;
  /**
   * User-picked models per provider. Published over every record, so editing them never
   * invalidates a client or rediscovers a catalogue.
   */
  shownModels: ReadonlyMap<AgentProvider, readonly string[]>;
}

interface Target {
  bindings: Map<AgentProvider, CatalogBinding>;
  snapshot: ProviderSnapshot;
  /** Reads waiting on this target's probes; refreshes never forget a target while one waits. */
  readers: number;
}

type ProviderCatalogScope = { scope: "global" } | { scope: "workspace"; cwd: string };

interface ProviderSnapshotTarget {
  snapshotCwd: string;
  catalogScope: ProviderCatalogScope;
}

export class ProviderSnapshotManager {
  readonly remoteModels = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  private readonly catalogs = new Map<string, Map<AgentProvider, ProviderCatalog>>();
  private readonly targets = new Map<string, Target>();
  private readonly statWorkspaceDirectory: (cwd: string) => Promise<unknown>;
  /** One directory check per cwd at a time, so a stalled mount can't pile up blocked stats. */
  private readonly directoryChecks = new Map<string, Promise<boolean>>();
  private readonly usageActivityCache = new Map<AgentProvider, { at: number; active: boolean }>();
  private readonly events = new EventEmitter();
  private destroyed = false;
  /** Aborts provider work in flight when the manager stops. */
  private readonly stopped = new AbortController();
  private readonly runningProbes = new Set<Promise<void>>();
  private refreshTimeoutMs: number;
  private diagnosticTimeoutMs: number;
  private readonly logger: Logger;
  private readonly openCodeAccountRoot?: string;
  private readonly ompAccountRoot?: string;
  private readonly copilotAccountRoot?: string;
  private readonly codexAccountRoot?: string;
  private readonly claudeAccountRoot?: string;
  private readonly ambleHome?: string;
  private readonly remoteTerminalHost?: RemoteTerminalHost;
  private readonly remoteContextStore?: RemoteContextStore;
  private readonly remoteContextAuthority?: RemoteContextAuthority;
  private readonly workspaceGitService?: Pick<WorkspaceGitService, "resolveRepoRoot">;
  private readonly managedProcesses?: ManagedProcessRegistry;
  private readonly openCodeBridge?: OpenCodeBridge;
  private readonly storeInProcessRuntime?: StoreInProcessRuntime;
  private readonly migratedFeatures: readonly MigratedFeature[];
  private readonly instanceStorage?: ProviderInstanceStorage;
  private readonly builtinInstanceHooks?: Record<string, ProviderInstanceHooks>;
  // Keyed by port, so a reconfigured instance never shows what was read from its predecessor.
  private readonly instanceSettings = new LatestReading<
    ProviderInstancePort,
    ProviderInstanceSettingsSnapshot
  >();
  private readonly signInCommands = new LatestReading<ProviderInstancePort, string>();
  private readonly isDev: boolean;
  private readonly extraClients: Partial<Record<AgentProvider, AgentClient>>;
  private runtimeSettings: AgentProviderRuntimeSettingsMap | undefined;
  private providerOverrides: Record<string, ProviderOverride> | undefined;
  private baseProviderOverrides: Record<string, ProviderOverride> | undefined;
  private removedProviders: ReadonlySet<string>;
  private generation: RegistryGeneration;
  private readonly targetUsageScopes = new Map<string, TargetUsageScopeCacheEntry>();
  private readonly shownModelRecords = new WeakMap<
    ProviderSnapshotRecord,
    ProviderSnapshotRecord
  >();
  private providerClients: Record<AgentProvider, AgentClient>;
  private readonly ownedClients = new Set<AgentClient>();
  private readonly pluginProviders: PluginAgentClientRegistry;
  /** Installation links and versions; separate from availability and discovery. */
  readonly installations: ProviderInstallations;
  private pluginProvidersSettled = false;
  private readonly installationChecks: InstallationCheckCache;
  private readonly warnedAdvisoryMissing = new Set<string>();
  private readonly catalogCache: ProviderCatalogCache | null;
  private readonly refreshSchedule: ProviderRefreshSchedule | null;

  constructor(options: ProviderSnapshotManagerOptions) {
    this.logger = options.logger;
    this.openCodeAccountRoot = options.openCodeAccountRoot;
    this.ompAccountRoot = options.ompAccountRoot;
    this.copilotAccountRoot = options.copilotAccountRoot;
    this.codexAccountRoot = options.codexAccountRoot;
    this.claudeAccountRoot = options.claudeAccountRoot;
    this.ambleHome = options.ambleHome;
    this.remoteTerminalHost = options.remoteTerminalHost;
    this.remoteContextStore = options.remoteContextStore;
    this.remoteContextAuthority = options.remoteContextAuthority;
    this.statWorkspaceDirectory = options.statWorkspaceDirectory ?? stat;
    this.catalogCache = options.catalogCachePath
      ? new ProviderCatalogCache(options.catalogCachePath, this.logger)
      : null;
    this.pluginProviders = new PluginAgentClientRegistry(
      options.logger.child({ module: "plugin-providers" }),
    );
    this.workspaceGitService = options.workspaceGitService;
    this.managedProcesses = options.managedProcesses;
    this.openCodeBridge = options.openCodeBridge;
    this.storeInProcessRuntime = options.storeInProcessRuntime;
    // Owner decision: a moved-to-plugin state is not carried, so the host table is empty
    // unless a caller supplies one (no "install" placeholder). Registration hand-off still uses
    // MIGRATED_FEATURES; see replacePluginProviders.
    this.migratedFeatures = options.migratedFeatures ?? [];
    this.installationChecks = new InstallationCheckCache(options.installationCache);
    this.instanceStorage = options.instanceStorage;
    this.builtinInstanceHooks = options.builtinInstanceHooks;
    this.isDev = options.isDev === true;
    this.remoteTerminalHost = options.remoteTerminalHost;
    this.remoteContextStore = options.remoteContextStore;
    this.remoteContextAuthority = options.remoteContextAuthority;
    this.extraClients = options.extraClients ?? {};
    this.runtimeSettings = options.runtimeSettings;
    this.providerOverrides = options.providerOverrides;
    this.baseProviderOverrides = options.providerOverrides;
    this.removedProviders = new Set(options.removedProviders);
    this.refreshTimeoutMs = providerRefreshDeadline(options.refreshTimeoutMs);
    this.diagnosticTimeoutMs = resolveDiagnosticTimeoutMs(
      options.diagnosticTimeoutMs,
      this.refreshTimeoutMs,
    );
    this.generation = this.createGeneration(
      this.buildRegistry(this.runtimeSettings, this.providerOverrides),
      this.providerOverrides,
    );
    this.providerClients = {
      ...this.extraClients,
    } as Record<AgentProvider, AgentClient>;
    for (const client of Object.values(this.providerClients)) this.ownedClients.add(client);
    this.installations = new ProviderInstallations({
      logger: options.logger.child({ module: "provider-installations" }),
      resolveClient: (provider) => {
        const definition = this.generation.definitions[provider];
        return definition ? this.ensureClient(provider, definition) : null;
      },
      refreshProvider: (provider) => this.refreshSettingsSnapshot({ providers: [provider] }),
    });
    this.refreshSchedule = options.backgroundRefresh
      ? new ProviderRefreshSchedule({
          intervalMs: options.backgroundRefresh.intervalMs,
          timers: options.backgroundRefresh.timers ?? systemProviderRefreshTimers,
          refresh: (provider) => this.refreshAllTargets([provider], "background"),
          logger: options.logger,
        })
      : null;
    this.refreshSchedule?.setProviders(this.getBackgroundRefreshProviderIds());
  }

  getSnapshot(cwd?: string): ProviderSnapshot {
    const target = resolveProviderSnapshotTarget(cwd);
    return this.getSnapshotForTarget(target);
  }

  async refreshSnapshotForCwd(options: ProviderSnapshotRefreshOptions): Promise<void> {
    invalidateExecutableCache();
    const snapshotCwd = resolveSnapshotCwd(options.cwd);
    const target = createWorkspaceSnapshotTarget(snapshotCwd);
    const providers = this.resolveRefreshProviders(options.providers);
    const providersToRefresh = providers ?? this.getProviderIds();
    await this.refreshProviders(target, providersToRefresh, "manual");
  }

  /** Invalidate credential-dependent discovery without renewing idle logins or replacing sessions. */
  invalidateProviders(providers: readonly AgentProvider[]): void {
    for (const provider of providers) {
      this.catalogCache?.deleteProvider(provider);
      // A cached usage scope holds the environment the old credentials produced.
      this.targetUsageScopes.delete(provider);
      this.usageActivityCache.delete(provider);
    }
    this.clearProviderSnapshots(providers);
  }

  /**
   * Invalidate providers whose credentials changed. Returns them plus the base providers derived
   * ones run on, which is what usage sources are keyed by.
   */
  private invalidateCredentials(providers: readonly AgentProvider[]): AgentProvider[] {
    this.invalidateProviders(providers);
    const bases = providers.flatMap(
      (provider) => this.generation.definitions[provider]?.derivedFromProviderId ?? [],
    );
    return [...new Set([...providers, ...bases])];
  }

  private clearProviderSnapshots(providers: readonly AgentProvider[]): void {
    for (const [key, catalogs] of this.catalogs) {
      for (const provider of providers) catalogs.delete(provider);
      if (catalogs.size === 0) this.catalogs.delete(key);
    }
    for (const target of this.targets.values()) {
      for (const provider of providers) target.bindings.delete(provider);
    }
    this.publishTargets(this.targets.keys());
  }

  async refreshSettingsSnapshot(
    options: Omit<ProviderSnapshotRefreshOptions, "cwd"> = {},
  ): Promise<void> {
    invalidateExecutableCache();
    const providers = this.resolveRefreshProviders(options.providers);
    await this.refreshAllTargets(providers ?? this.getProviderIds(), "manual");
  }

  private async refreshAllTargets(
    providers: AgentProvider[],
    reason: RefreshReason,
  ): Promise<void> {
    const target = createGlobalSnapshotTarget();
    const homeCwd = target.snapshotCwd;
    this.getOrCreateTarget(homeCwd);
    // Refresh the global target first so passive workspace warmUps in flight cannot steal a
    // premature stale marker on a shared provider key and spawn a duplicate probe.
    await this.refreshProviders(target, providers, reason);
    const refreshedGlobalKeys = new Map<AgentProvider, string | undefined>();
    const globalTarget = this.targets.get(homeCwd);
    for (const provider of providers) {
      refreshedGlobalKeys.set(provider, globalTarget?.bindings.get(provider)?.key);
    }
    for (const [catalogKey, catalogs] of this.catalogs) {
      for (const provider of providers) {
        if (refreshedGlobalKeys.get(provider) === catalogKey) continue;
        const catalog = catalogs.get(provider);
        if (!catalog || (reason === "background" && catalog.load)) continue;
        catalogs.set(provider, {
          result: catalog.result,
          stale: strongerRefresh(catalog.stale, reason),
        });
      }
    }
    // Refresh each known workspace target: provider keys hit the freshly populated global
    // catalogue above, while target-scoped providers discover again in their own context.
    // Amble does not hold the caller on those workspace reads, including the missing-directory
    // prune that comes first.
    void this.pruneMissingWorkspaceTargets().then((cwds) =>
      Promise.allSettled(
        cwds
          .filter((cwd) => cwd !== homeCwd)
          .map((cwd) => {
            const due =
              reason === "background" ? this.providersSharingCatalog(cwd, providers) : providers;
            return due.length ? this.warmUp(createWorkspaceSnapshotTarget(cwd), due) : undefined;
          }),
      ),
    );
  }

  /**
   * The providers whose catalogue for this directory is one they also share elsewhere. A timer
   * must not probe the others: asking OpenCode about a directory starts that directory's MCP
   * tool servers, and asking every 30 minutes kept them all running. Their catalogue is already
   * marked stale, so the next read of the directory refreshes it.
   */
  private providersSharingCatalog(cwd: string, providers: AgentProvider[]): AgentProvider[] {
    const bindings = this.targets.get(cwd)?.bindings;
    return providers.filter((provider) => {
      const key = bindings?.get(provider)?.key;
      return key !== undefined && key !== targetCatalogKey(cwd);
    });
  }

  /**
   * Forgets workspace targets whose directory is gone (archived or deleted worktrees) and returns
   * the rest. Probing a missing cwd can only run into the provider's ready timeout, and those
   * probes share each provider's discovery limiter with the agents being created. A client that
   * asks about the cwd again registers it again. A missing target that a read is still waiting on
   * is left alone, neither forgotten nor probed again, so the read gets its own probe's result.
   */
  private async pruneMissingWorkspaceTargets(): Promise<string[]> {
    const cwds = [...this.targets.keys()].filter((cwd) => !isGlobalProviderSnapshotKey(cwd));
    const isMissing = await Promise.all(cwds.map((cwd) => this.directoryIsMissing(cwd)));
    const live: string[] = [];
    cwds.forEach((cwd, index) => {
      const target = this.targets.get(cwd);
      if (!target) return;
      if (!isMissing[index]) {
        live.push(cwd);
        return;
      }
      if (target.readers > 0) return;
      this.targets.delete(cwd);
      this.catalogs.delete(targetCatalogKey(cwd));
    });
    return live;
  }

  private directoryIsMissing(cwd: string): Promise<boolean> {
    let check = this.directoryChecks.get(cwd);
    if (!check) {
      check = this.statWorkspaceDirectory(cwd).then(
        () => false,
        (error: NodeJS.ErrnoException) =>
          // Anything else (permissions, I/O) leaves the decision to the provider's own probe.
          error.code === "ENOENT" || error.code === "ENOTDIR",
      );
      this.directoryChecks.set(cwd, check);
      void check.finally(() => this.directoryChecks.delete(cwd));
    }
    // A check that doesn't answer in time counts as present, like other uncertain errors.
    return withTimeout(
      check,
      WORKSPACE_DIRECTORY_CHECK_TIMEOUT_MS,
      `Timed out checking workspace directory ${cwd}`,
    ).catch(() => false);
  }

  async warmUpSnapshotForCwd(options: ProviderSnapshotWarmUpOptions): Promise<void> {
    const target = resolveProviderSnapshotTarget(options.cwd);
    const snapshotCwd = target.snapshotCwd;
    const providers = this.resolveRefreshProviders(options.providers);
    if (options.providers && providers?.length === 0) {
      return;
    }

    const providersToWarm = this.resolveProvidersToWarm(snapshotCwd, providers);
    if (providersToWarm.length === 0) {
      return;
    }
    await this.warmUp(target, providersToWarm);
  }

  async refresh(options: ProviderSnapshotRefreshOptions): Promise<void> {
    await this.refreshSnapshotForCwd(options);
  }

  remoteModelSourceProviders(options: { owner?: boolean } = {}): string[] {
    const eligible = new Set(
      Object.entries(this.getAgentManagerProviderState().providerDefinitions)
        .filter(([id, definition]) => {
          const policy = providerAccountSharingPolicy(id, definition);
          return policy === "lendable" || (policy === "owner-only" && options.owner === true);
        })
        .map(([id]) => id),
    );
    return Object.entries(this.generation.definitions)
      .filter(
        ([id, definition]) =>
          definition.enabled &&
          eligible.has(id) &&
          (id === "opencode" ||
            definition.derivedFromProviderId === "opencode" ||
            id === "claude" ||
            definition.derivedFromProviderId === "claude" ||
            (options.owner === true && (definition.derivedFromProviderId ?? id) === "codex") ||
            this.remoteModelSourceOpenAiKey(id) !== null),
      )
      .map(([id]) => id);
  }

  remoteModelSourceIsolation(
    provider: string,
    options: { owner?: boolean } = {},
  ): "opencode" | "claude" | "codex" | null {
    const definition = this.generation.definitions[provider];
    if (!definition?.enabled) return null;
    if (!this.remoteModelSourceProviders(options).includes(provider)) return null;
    const base = definition.derivedFromProviderId ?? provider;
    return base === "opencode" || base === "claude" || (base === "codex" && options.owner === true)
      ? base
      : null;
  }

  /** Explicit host API-key profiles can use a no-tools Responses request. CLI OAuth is never exported. */
  remoteModelSourceOpenAiKey(provider: string): string | null {
    const definition = this.generation.definitions[provider];
    if (!definition?.enabled || (definition.derivedFromProviderId ?? provider) !== "codex")
      return null;
    const own = this.providerOverrides?.[provider];
    const parent = own?.extends ? this.providerOverrides?.[own.extends] : undefined;
    const env = { ...parent?.env, ...own?.env };
    const endpoint = env.OPENAI_BASE_URL?.trim().replace(/\/+$/u, "");
    if (endpoint && endpoint !== "https://api.openai.com/v1") return null;
    const key = env.OPENAI_API_KEY?.trim();
    return key && !/\{(?:env|file):/i.test(key) ? key : null;
  }

  listRegisteredProviderIds(): AgentProvider[] {
    return this.getProviderIds();
  }

  hasProvider(provider: AgentProvider): boolean {
    return Object.prototype.hasOwnProperty.call(this.generation.definitions, provider);
  }

  supportsConfigRequiredProvider(provider: AgentProvider): boolean {
    return this.pluginProviders.definitions()[provider]?.requiresConfiguration === true;
  }

  supportsRemoteTerminalTools(): boolean {
    return this.remoteTerminalHost !== undefined;
  }

  getProviderLabel(provider: AgentProvider): string {
    return this.generation.definitions[provider]?.label ?? provider;
  }

  getAgentManagerProviderState(): AgentManagerProviderState {
    return this.createAgentManagerState(this.generation.definitions, this.providerClients);
  }

  /** Enabled providers that configure their own env or command, for host usage discovery. */
  async listProviderEnvironments(): Promise<ProviderUsageEnvironment[]> {
    const environments = await Promise.all(
      this.generation.order.map((provider) => this.describeUsageEnvironment(provider)),
    );
    return environments.filter((entry): entry is ProviderUsageEnvironment => entry !== null);
  }

  /** Whether the user gave this provider its own env, command or instance settings. */
  private configuresLaunch(definition: ProviderDefinition): boolean {
    const settings = definition.configuration?.runtimeSettings;
    return Boolean(settings?.env || settings?.command || definition.configuration?.instance);
  }

  /**
   * The settings and launch of one provider configuration, for usage lookups. The client is taken
   * with the definition, before any hook is awaited: a config change while a hook runs installs a
   * new generation, and the new client must not answer for the old settings.
   */
  private async resolveUsageConfiguration(provider: AgentProvider, definition: ProviderDefinition) {
    const client = this.ensureClient(provider, definition);
    const runtimeSettings = await definition.launchRuntimeSettings();
    return { client, runtimeSettings, resolveLaunch: () => client.resolveUsageLaunch?.() };
  }

  private async describeUsageEnvironment(
    provider: AgentProvider,
  ): Promise<ProviderUsageEnvironment | null> {
    const definition = this.generation.definitions[provider];
    if (!definition?.enabled || !this.configuresLaunch(definition)) return null;
    const baseProvider = definition.derivedFromProviderId ?? provider;
    const usage = await this.resolveUsageConfiguration(provider, definition).catch(
      (error: unknown) => {
        // An instance that cannot resolve must not be discovered under the ambient environment.
        this.logger.warn(
          { provider, err: error },
          "Skipping provider instance for usage discovery",
        );
        return null;
      },
    );
    if (!usage) return null;
    const { client, runtimeSettings } = usage;
    let resolvedLaunch: Awaited<ReturnType<typeof usage.resolveLaunch>>;
    try {
      resolvedLaunch = await usage.resolveLaunch();
    } catch (error) {
      this.logger.warn(
        { provider, err: error },
        "Failed to resolve provider launch for usage discovery",
      );
      // An instance whose configuration was replaced while it resolved has no launch to fall back to.
      if (definition.configuration?.instance) return null;
    }
    const env = resolvedLaunch?.env ?? createProviderEnv({ baseEnv: process.env, runtimeSettings });
    let launch: ProviderUsageEnvironment["launch"];
    if (resolvedLaunch) {
      launch = { command: resolvedLaunch.command, args: resolvedLaunch.args };
    } else if (!client.resolveUsageLaunch) {
      launch = buildProviderUsageLaunch(baseProvider, runtimeSettings, env);
    }
    return {
      provider: baseProvider,
      label: definition.label,
      env,
      configuredEnvKeys: Object.keys(runtimeSettings?.env ?? {}),
      ...(launch ? { launch } : {}),
    };
  }

  private createAgentManagerState(
    definitions: Record<AgentProvider, ProviderDefinition>,
    providerClients: Record<AgentProvider, AgentClient>,
  ): AgentManagerProviderState {
    const providerDefinitions: AgentManagerProviderState["providerDefinitions"] = {};
    const clients: AgentManagerProviderState["clients"] = {};
    for (const [provider, definition] of Object.entries(definitions)) {
      const params = definition.configuration?.providerParams as
        | Record<string, unknown>
        | undefined;
      const keySource =
        params?.ambleDirectKey === true
          ? directKeySource(
              typeof params.ambleDirectKeyProvider === "string"
                ? params.ambleDirectKeyProvider
                : (definition.derivedFromProviderId ?? ""),
            )
          : undefined;
      providerDefinitions[provider] = {
        enabled: definition.enabled,
        label: definition.label,
        ...this.cliAccountIdentity(provider, definition),
        ...this.providerCopySignIn(provider, definition),
        isRemoteModel: definition.configuration?.remoteModel === true,
        ...(definition.configuration?.supportsHarnessExperiments === true
          ? { supportsHarnessExperiments: true }
          : {}),
        derivedFromProviderId: definition.derivedFromProviderId,
        directKeySource:
          keySource?.agent === definition.derivedFromProviderId ? keySource.id : undefined,
        validateOptions: definition.validateOptions,
        applyOptions: definition.applyOptions,
        nativeSessionStoreKey: definition.nativeSessionStoreKey,
      };
      if (definition.enabled) {
        clients[provider] = this.ensureClient(provider, definition, providerClients);
      }
    }
    for (const [provider, client] of Object.entries(this.extraClients)) {
      if (client) {
        clients[provider] = client;
      }
    }
    return { providerDefinitions, clients };
  }

  /** Called after built-in and configured plugin startup has completed, including disabled plugins. */
  settlePluginProviders(): void {
    if (this.pluginProvidersSettled) return;
    this.pluginProvidersSettled = true;
    this.warnUnknownProviderOverrides();
  }

  private warnUnknownProviderOverrides(): void {
    if (!this.pluginProvidersSettled) return;
    for (const [provider, override] of Object.entries(this.providerOverrides ?? {})) {
      if (!override.extends && !this.generation.definitions[provider]) {
        this.logger.warn({ provider }, "Provider override matches no registered provider");
      }
    }
  }

  replacePluginProviders(
    registrations: readonly HostedProviderRegistration[],
  ): AgentManagerProviderState {
    for (const registration of registrations) {
      // The plugin service has already checked that a migrated id belongs to its declared owner.
      // The host table decides the hand-off, so this must not follow the placeholder table above:
      // that one is empty by default and an owning plugin would be rejected.
      const handedToPlugin =
        featureForProvider(MIGRATED_FEATURES, registration.id) !== undefined ||
        featureForProvider(this.migratedFeatures, registration.id) !== undefined;
      if (
        (BUILTIN_PROVIDER_IDS.includes(registration.id) && !handedToPlugin) ||
        this.extraClients[registration.id]
      ) {
        throw new Error(`Plugin provider '${registration.id}' conflicts with a built-in provider`);
      }
    }
    const previousPlugins = this.pluginProviders.definitions();
    const clients = { ...this.providerClients };
    // Materialize fallible installed clients before retiring any plugin runtime.
    this.createAgentManagerState(this.generation.definitions, clients);
    this.pluginProviders.replace(registrations);
    const plugins = this.pluginProviders.definitions();
    const retiredProviders = Object.keys(previousPlugins).filter(
      (provider) =>
        previousPlugins[provider] !== plugins[provider] &&
        !this.providerOverrides?.[provider]?.extends,
    );
    const definitions = this.buildRegistry(this.runtimeSettings, this.providerOverrides);
    const changed = new Set<AgentProvider>();
    for (const provider of new Set([...this.generation.order, ...Object.keys(definitions)])) {
      const before = this.generation.definitions[provider];
      const after = definitions[provider];
      const registrationChanged =
        previousPlugins[provider] !== plugins[provider] &&
        !this.providerOverrides?.[provider]?.extends;
      if (
        registrationChanged ||
        !before ||
        !after ||
        !isDeepStrictEqual(before.configuration, after.configuration)
      ) {
        changed.add(provider);
        delete clients[provider];
      } else {
        definitions[provider] = before;
      }
    }
    for (const client of Object.values(clients)) this.ownedClients.add(client);
    const generation = this.createGeneration(definitions, this.providerOverrides);
    const state = this.createAgentManagerState(definitions, clients);
    this.installGeneration(generation, clients, changed);
    return { ...state, retiredProviders };
  }

  private ensureClient(
    provider: AgentProvider,
    definition: ProviderDefinition,
    clients = this.providerClients,
  ): AgentClient {
    const existing = clients[provider];
    if (existing) {
      return existing;
    }
    const client = definition.createClient(this.logger);
    clients[provider] = client;
    this.ownedClients.add(client);
    return client;
  }

  async resolveUsageLaunch(provider: string) {
    const definition = this.generation.definitions[provider];
    if (!definition?.enabled) return undefined;
    return this.ensureClient(provider, definition).resolveUsageLaunch?.();
  }

  /** The usage scope of one provider configuration: its env and launch come from the same definition. */
  private async buildTargetUsageScope(provider: AgentProvider, definition: ProviderDefinition) {
    const usage = await this.resolveUsageConfiguration(provider, definition);
    const env = createProviderEnv({ baseEnv: process.env, runtimeSettings: usage.runtimeSettings });
    const launch = await usage.resolveLaunch();
    return {
      kind: "session" as const,
      provider: definition.derivedFromProviderId ?? provider,
      env,
      ...(launch ? { launch } : {}),
    };
  }

  async resolveTargetUsageScope(target: { provider: string; model?: string }) {
    const definition = this.generation.definitions[target.provider];
    let cached = this.targetUsageScopes.get(target.provider);
    if (!cached || Date.now() - cached.at >= 60_000) {
      if (!definition?.enabled) return null;
      const scope = this.buildTargetUsageScope(target.provider, definition);
      cached = { at: Date.now(), scope };
      this.targetUsageScopes.set(target.provider, cached);
      void scope.catch(() => {
        if (this.targetUsageScopes.get(target.provider)?.scope === scope)
          this.targetUsageScopes.delete(target.provider);
      });
    }
    try {
      return { ...(await cached.scope), model: target.model };
    } catch (error) {
      if (definition?.configuration?.instance === undefined) throw error;
      this.logger.warn(
        { provider: target.provider, err: error },
        "Skipping provider instance scope",
      );
      return null;
    }
  }

  /**
   * Whether `provider` (or a custom provider derived from it) is enabled and installed on this
   * host. Used as a hint for whether discovered usage accounts start shown.
   */
  async isProviderActiveForUsage(
    provider: string,
    options: { forceRefresh?: boolean; timeoutMs?: number; ttlMs?: number } = {},
  ): Promise<boolean> {
    const matching = this.generation.order
      .map((id) => ({ id, definition: this.generation.definitions[id] }))
      .filter(
        (candidate): candidate is { id: AgentProvider; definition: ProviderDefinition } =>
          candidate.definition !== undefined &&
          candidate.definition.enabled &&
          (candidate.id === provider || candidate.definition.derivedFromProviderId === provider),
      );
    if (matching.length === 0) return false;

    const forceRefresh = options.forceRefresh === true;
    const ttlMs = options.ttlMs ?? USAGE_PROVIDER_ACTIVITY_TTL_MS;
    const timeoutMs = options.timeoutMs ?? USAGE_PROVIDER_ACTIVITY_TIMEOUT_MS;
    const now = Date.now();

    const unresolved: Array<{ id: AgentProvider; definition: ProviderDefinition }> = [];
    if (forceRefresh) {
      unresolved.push(...matching);
    } else {
      for (const candidate of matching) {
        const cached = this.usageActivityCache.get(candidate.id);
        if (cached && now - cached.at < ttlMs) {
          if (cached.active) return true;
          continue;
        }
        unresolved.push(candidate);
      }
      if (unresolved.length === 0) return false;
    }

    const results = await Promise.all(
      unresolved.map(({ id, definition }) => this.probeUsageActivity(id, definition, timeoutMs)),
    );
    return results.some(Boolean);
  }

  private async probeUsageActivity(
    provider: AgentProvider,
    definition: ProviderDefinition,
    timeoutMs: number,
  ): Promise<boolean> {
    const generation = this.generation;
    const controller = new AbortController();
    const timedOut = Symbol("usage-provider-activity-timeout");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<typeof timedOut>((finish) => {
      timer = setTimeout(() => {
        controller.abort();
        finish(timedOut);
      }, timeoutMs);
    });
    const probe = this.ensureClient(provider, definition)
      .isAvailable(controller.signal, { scope: "global", force: true })
      .then(
        (active) => ({ ok: true as const, active }),
        () => ({ ok: false as const, active: false }),
      );
    try {
      const outcome = await Promise.race([probe, deadline]);
      if (outcome === timedOut) {
        // Fail open without caching when a slow probe misses the deadline; a subsequent read
        // picks up the real status once the provider snapshot finishes loading.
        return true;
      }
      if (outcome.ok && this.generation === generation) {
        this.usageActivityCache.set(provider, { at: Date.now(), active: outcome.active });
      }
      return outcome.active;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async listProviders(input: ProviderSnapshotReadOptions = {}): Promise<ProviderSnapshotEntry[]> {
    return this.readProviders(input);
  }

  async getProvider(input: ProviderSnapshotProviderOptions): Promise<ProviderSnapshotEntry> {
    const [entry] = await this.readProviders(
      { ...input, providers: [input.provider] },
      { retryError: true },
    );
    if (!entry) {
      throw new Error(`Provider ${input.provider} is not configured`);
    }
    return entry;
  }

  private async readProviders(
    input: ProviderSnapshotReadOptions,
    { retryError = false }: { retryError?: boolean } = {},
  ): Promise<ProviderSnapshotEntry[]> {
    const target = resolveProviderSnapshotTarget(input.cwd);
    const providerFilter = input.providers ? new Set(input.providers) : null;
    let snapshot: ProviderSnapshot;
    if (input.wait) {
      const waited = this.getOrCreateTarget(target.snapshotCwd);
      waited.readers++;
      try {
        const providers = this.resolveRefreshProviders(input.providers);
        await this.warmUp(target, providers, {
          retryError: retryError && target.catalogScope.scope === "workspace",
        });
      } finally {
        waited.readers--;
      }
      snapshot = this.getOrCreateTarget(target.snapshotCwd).snapshot;
    } else {
      snapshot = this.getSnapshotForTarget(target, input.providers);
    }
    const entries = snapshot.records.map(({ entry }) => entry);
    return providerFilter ? entries.filter((entry) => providerFilter.has(entry.provider)) : entries;
  }

  async validateAgentConfiguration(
    input: AgentConfigurationValidationInput,
  ): Promise<HubExecutionAgentValidationIssue[]> {
    if (!this.hasProvider(input.provider)) {
      return [
        {
          path: ["provider"],
          message: `Provider '${input.provider}' is not configured`,
        },
      ];
    }

    const provider = await this.getProvider({
      provider: input.provider,
      cwd: input.cwd,
      wait: true,
    });
    if (!provider.enabled) {
      return [{ path: ["provider"], message: `Provider '${input.provider}' is disabled` }];
    }
    if (provider.status !== "ready") {
      return [
        {
          path: ["provider"],
          message:
            provider.status === "error" && provider.error
              ? provider.error
              : `Provider '${input.provider}' is not available`,
        },
      ];
    }

    return validateAgentConfigurationAgainstProvider({
      input: convertLegacyClaudeUltracode(
        input,
        resolveAdapter({
          provider: input.provider,
          extendsOf: (id) => this.generation.definitions[id]?.derivedFromProviderId,
        }),
      ),
      provider,
      validateOptions: this.generation.definitions[input.provider]!.validateOptions,
    });
  }

  async listModels(input: ProviderSnapshotProviderOptions): Promise<AgentModelDefinition[]> {
    const entry = await this.getReadyProvider(input);
    return filterSelectableAgentModels(entry.models);
  }

  async listModes(input: ProviderSnapshotProviderOptions): Promise<AgentMode[]> {
    const entry = await this.getReadyProvider(input);
    return entry.modes ?? [];
  }

  /**
   * How much freedom a mode and its options give, for the agent caller policy. Everything here is
   * read only by that policy: how create settings are resolved is unchanged.
   */
  /** Adapters with an execution hook or an approval intercept in their unattended mode. */
  supportsUnattendedCommandFloor(provider: AgentProvider): boolean {
    const adapter = this.generation.definitions[provider]?.derivedFromProviderId ?? provider;
    return adapter === "claude" || adapter === "opencode";
  }

  classifyMode(input: {
    provider: AgentProvider;
    cwd: string;
    modeId: string | null;
    providerOptions?: ProviderOptions;
    controls?: AgentOptionControl[];
    availableModes?: readonly AgentMode[];
    useDefaultModeFallback?: boolean;
  }): AgentModePrivilege {
    const definition = this.generation.definitions[input.provider];
    const snapshotTarget = resolveProviderSnapshotTarget(input.cwd);
    const snapshotModes = this.targets
      .get(snapshotTarget.snapshotCwd)
      ?.snapshot.records.find(({ entry }) => entry.provider === input.provider)?.entry.modes;
    const availableModes = mergeAgentModeMetadata(
      input.availableModes,
      mergeAgentModeMetadata(snapshotModes, definition?.modes),
    );
    const config: AgentSessionConfig = {
      provider: input.provider,
      cwd: input.cwd,
      ...(input.modeId ? { modeId: input.modeId } : {}),
      ...(input.providerOptions ? { providerOptions: input.providerOptions } : {}),
    };
    const unattendedInput = {
      modeId: input.modeId,
      config,
      controls: input.controls,
      availableModes,
    };
    const isUnattended =
      (definition
        ? definition.isCreateConfigUnattended(unattendedInput)
        : isDefaultAgentCreateConfigUnattended(unattendedInput)) ||
      // Codex options that stop asking or leave the sandbox count as unattended.
      ((definition?.derivedFromProviderId ?? input.provider) === "codex" &&
        (input.providerOptions?.approval_policy === "never" ||
          input.providerOptions?.sandbox_mode === "danger-full-access"));
    return classifyModePrivilege({
      provider: input.provider,
      modeId: input.modeId,
      isUnattended,
      availableModes,
      defaultModeId: input.useDefaultModeFallback ? definition?.defaultModeId : undefined,
    });
  }

  async resolveDefaultModel(input: ResolveDefaultModelOptions): Promise<string | undefined> {
    try {
      const trimmed = input.requestedModel?.trim();
      if (trimmed) {
        return trimmed;
      }
      const models = await this.listModels({
        provider: input.provider,
        cwd: input.cwd ? expandTilde(input.cwd) : undefined,
        wait: true,
      });
      const preferred = models.find((model) => model.isDefault) ?? models[0];
      return preferred?.id;
    } catch (error) {
      this.logger.warn({ err: error, provider: input.provider }, "Failed to resolve default model");
      return undefined;
    }
  }

  async resolveCreateConfig(
    input: ResolveProviderCreateConfigOptions,
  ): Promise<ResolvedProviderCreateConfig> {
    const entry = await this.getReadyProvider({
      cwd: input.cwd,
      provider: input.provider,
      wait: true,
    });
    const definition = this.requireProvider(input.provider);
    const parent = input.parent ? this.resolveParent(input.parent) : null;
    return definition.resolveCreateConfig({
      provider: input.provider,
      requestedMode: input.selectMode ? input.selectMode(entry.modes ?? []) : input.requestedMode,
      providerOptions: input.providerOptions,
      parent,
      unattended: input.unattended || parent?.isUnattended === true,
      availableModes: entry.modes ?? [],
    });
  }

  /** Probe an inactive transferred account without making it available to agents. */
  async qualifyTransferredAccount(provider: string): Promise<boolean> {
    const definition = this.requireProvider(provider);
    const params = definition.configuration?.providerParams as Record<string, unknown> | undefined;
    if (params?.ambleCliAccount !== true || typeof params.ambleAccountTransferId !== "string")
      return false;
    const generation = this.generation;
    const client = this.ensureClient(provider, definition);
    const catalog = await runProviderRefreshWithDeadline({
      label: definition.label,
      timeoutMs: this.refreshTimeoutMs,
      operation: async (context) => {
        const options = { scope: "global" as const, force: true };
        if (
          !(await raceProviderRefreshAbort(
            context.signal,
            client.isAvailable(context.signal, options),
          ))
        )
          return null;
        return await definition.fetchCatalog(options, client, context);
      },
    });
    return (
      !this.destroyed &&
      this.generation === generation &&
      !!catalog &&
      filterSelectableAgentModels(normalizeAgentModelCatalog(catalog.models)).length > 0
    );
  }

  async resolveProviderSetup(provider: AgentProvider) {
    const definition = this.requireProvider(provider);
    const client = this.ensureClient(provider, definition);
    const params = definition.configuration?.providerParams as Record<string, unknown> | undefined;
    const source =
      params?.ambleDirectKey === true
        ? directKeySource(
            typeof params.ambleDirectKeyProvider === "string"
              ? params.ambleDirectKeyProvider
              : (definition.derivedFromProviderId ?? ""),
          )
        : undefined;
    return {
      base: definition.derivedFromProviderId ?? provider,
      nativeLoginHome:
        params?.ambleAccountTransferId !== undefined
          ? definition.configuration?.runtimeSettings?.env?.[
              (definition.derivedFromProviderId ?? provider) === "claude"
                ? "CLAUDE_CONFIG_DIR"
                : "CODEX_HOME"
            ]
          : undefined,
      keySource: source?.agent === definition.derivedFromProviderId ? source : undefined,
      accountService:
        typeof params?.ambleCliAccountService === "string"
          ? params.ambleCliAccountService
          : undefined,
      createNativeAccountSetup: client.createNativeAccountSetup?.bind(client),
      // A copy signs in to its own folder; without its launch settings the CLI would sign in the
      // computer's default account.
      settings: definition.configuration?.instance
        ? await definition.launchRuntimeSettings?.()
        : definition.configuration?.runtimeSettings,
      installed: await this.checkSetupInstallation(provider, definition, client),
    };
  }

  /** An explicit setup request is a real check; its answer also refreshes what snapshots remember. */
  private checkSetupInstallation(
    provider: AgentProvider,
    definition: ProviderDefinition,
    client: AgentClient,
  ): Promise<boolean> {
    const { key, baseId } = this.installationKey(provider, definition);
    return this.installationChecks.check(
      key,
      baseId,
      () =>
        runInstallationCheck(checkSetupInstallation(client), {
          logger: this.logger,
          provider,
          label: definition.label,
          timeoutMs: this.refreshTimeoutMs,
        }),
      { force: true, limited: false },
    );
  }

  async getProviderDiagnostic(provider: AgentProvider): Promise<ProviderDiagnosticResult> {
    const definition = this.generation.definitions[provider];
    if (!definition) {
      return {
        provider,
        diagnostic: formatProviderDiagnostic(provider, [
          { label: "Error", value: `Provider ${provider} is not configured` },
        ]),
      };
    }

    const baseDiagnosticPromise = this.getBaseProviderDiagnostic(provider, definition);
    const snapshotEntryPromise = this.refreshDiagnosticSnapshotEntry(provider);
    const [baseDiagnostic, entry] = await Promise.all([
      baseDiagnosticPromise,
      snapshotEntryPromise,
    ]);

    const modelCount = entry.status === "ready" ? String(entry.models?.length ?? 0) : "—";
    const status = formatProviderStatus(entry);
    const diagnostic = `${baseDiagnostic}\n  Models: ${modelCount}\n  Status: ${status}`;
    return { provider, diagnostic };
  }

  applyMutableProviderConfig(
    mutableProviders: MutableDaemonConfig["providers"] | undefined,
    options: ApplyMutableProviderConfigOptions = {},
  ): AgentManagerProviderState {
    const prepared = this.prepareMutableProviderConfig(mutableProviders, options);
    prepared.commit();
    return prepared.agentManagerState;
  }

  prepareMutableProviderConfig(
    mutableProviders: MutableDaemonConfig["providers"] | undefined,
    options: ApplyMutableProviderConfigOptions = {},
  ): PreparedMutableProviderConfig {
    const baseProviderOverrides = options.replace
      ? undefined
      : omitProviderOverrides(this.baseProviderOverrides, options.removeProviders ?? []);
    const runtimeSettings = options.replace ? undefined : this.runtimeSettings;
    const providerOverrides = applyMutableProviderConfigToOverrides(
      baseProviderOverrides,
      mutableProviders,
    );
    const removedProviders = new Set([
      ...(options.replace ? [] : this.removedProviders),
      ...(options.removeProviders ?? []),
    ]);
    for (const provider of Object.keys(mutableProviders ?? {})) removedProviders.delete(provider);
    const definitions = this.buildRegistry(runtimeSettings, providerOverrides, removedProviders);
    const changed = new Set<AgentProvider>();
    const clients = { ...this.providerClients };
    const retired = new Set(options.removeProviders ?? []);
    for (const provider of new Set([...this.generation.order, ...Object.keys(definitions)])) {
      const before = this.generation.definitions[provider];
      const after = definitions[provider];
      if (!before || !after || !isDeepStrictEqual(before.configuration, after.configuration)) {
        changed.add(provider);
        delete clients[provider];
        // The saved base provider changing makes the ID a new instance of another provider.
        if (
          this.providerOverrides?.[provider]?.extends !== providerOverrides?.[provider]?.extends
        ) {
          retired.add(provider);
        }
      } else {
        definitions[provider] = before;
      }
    }
    Object.assign(clients, this.extraClients);
    const generation = this.createGeneration(definitions, providerOverrides);
    const agentManagerState = this.createAgentManagerState(definitions, clients);
    // A port the new generation keeps serving is not retired, even if its ID was named.
    const deleted = [...retired].flatMap((provider) => {
      const port = this.generation.definitions[provider]?.instancePort;
      if (!port) return this.savedInstanceCleanup(provider);
      return definitions[provider]?.instancePort !== port ? [() => port.cleanup()] : [];
    });
    return {
      agentManagerState,
      commit: () => {
        this.baseProviderOverrides = baseProviderOverrides;
        this.runtimeSettings = runtimeSettings;
        this.providerOverrides = providerOverrides;
        this.removedProviders = removedProviders;
        // Retire first: installing the generation can already use a replacement under the same ID.
        for (const cleanup of deleted) this.cleanUpDeletedInstance(cleanup);
        this.installGeneration(generation, clients, changed);
      },
    };
  }

  /** A provider with no port right now, such as an offline plugin's own ID, may still have saved state. */
  private savedInstanceCleanup(provider: AgentProvider): Array<() => Promise<void>> {
    const storage = this.instanceStorage;
    if (!storage) return [];
    const baseProvider = this.providerOverrides?.[provider]?.extends ?? provider;
    return [() => removeSavedInstance({ id: provider, baseProvider, storage })];
  }

  /** A deleted instance takes its directory, secrets and provider-owned state with it. */
  private cleanUpDeletedInstance(cleanup: () => Promise<void>): void {
    cleanup().catch((error: unknown) => {
      this.logger.warn({ err: error }, "Failed to clean up a deleted provider instance");
    });
  }

  /**
   * Store or clear secrets of a provider instance, then re-check the provider with them. Returns
   * which secret fields now have a value, never the values. The snapshot shows the change by then.
   */
  async setInstanceSecrets(
    provider: AgentProvider,
    updates: Readonly<Record<string, string | null>>,
  ): Promise<Record<string, boolean>> {
    const port = this.generation.definitions[provider]?.instancePort;
    if (!port) {
      throw new Error(`Provider "${provider}" has no configurable instance settings`);
    }
    const secretStatus = await port.setSecrets(updates);
    this.instanceSettings.expire(port);
    this.signInCommands.expire(port);
    const definition = this.generation.definitions[provider];
    let described: Promise<unknown> | undefined;
    if (definition) {
      this.events.emit("instance-secrets-changed", this.invalidateCredentials([provider]));
      described = Promise.all([
        this.readInstanceSettings(provider, definition),
        this.readSignInCommand(provider, definition),
      ]);
    }
    // The refresh shares the reads under way rather than asking the provider again.
    this.refreshSettingsSnapshot({ providers: [provider] }).catch((error: unknown) => {
      this.logger.warn({ err: error, provider }, "Failed to refresh provider after secret change");
    });
    await described;
    return secretStatus;
  }

  /** Hear which providers a secret change made stale. Returns the unsubscribe. */
  onInstanceSecretsChanged(listener: (providers: readonly AgentProvider[]) => void): () => void {
    this.events.on("instance-secrets-changed", listener);
    return () => this.events.off("instance-secrets-changed", listener);
  }

  private installGeneration(
    generation: RegistryGeneration,
    clients: Record<AgentProvider, AgentClient>,
    changed: ReadonlySet<AgentProvider>,
  ): void {
    this.targetUsageScopes.clear();
    // A replaced client releases what it holds once no session runs on it.
    for (const [provider, client] of Object.entries(this.providerClients)) {
      if (clients[provider] !== client) client.retire?.();
    }
    for (const provider of changed) {
      this.generation.providerStates.get(provider)?.discoveryLimit.clearQueue();
      this.usageActivityCache.delete(provider);
      const before = this.generation.definitions[provider];
      const after = generation.definitions[provider];
      // Clear persisted disk cache when a provider is removed. Config changes that affect
      // discovery (command/args/env/providerOptions) already alter the persisted cache key,
      // while static model overlays (`models`/`additionalModels`) are applied live on hydration.
      if (before && !after) {
        this.catalogCache?.deleteProvider(provider);
      }
      this.carryInstanceSettings(before, after);
    }
    this.installationChecks.invalidate(changed);
    this.generation = generation;
    this.providerClients = clients;
    this.warnUnknownProviderOverrides();
    for (const [key, catalogs] of this.catalogs) {
      for (const provider of changed) catalogs.delete(provider);
      if (catalogs.size === 0) this.catalogs.delete(key);
    }
    for (const target of this.targets.values()) {
      for (const provider of changed) target.bindings.delete(provider);
    }
    this.publishTargets(this.targets.keys());
    this.refreshSchedule?.setProviders(this.getBackgroundRefreshProviderIds());
    this.refreshSchedule?.recordRefresh([...changed]);
    const providers = [...changed].filter((provider) => generation.definitions[provider]);
    if (providers.length === 0) return;
    for (const cwd of this.targets.keys()) {
      void this.warmUp(
        resolveProviderSnapshotTarget(cwd === GLOBAL_PROVIDER_SNAPSHOT_KEY ? undefined : cwd),
        providers,
      );
    }
  }

  /**
   * A rebuilt port has read nothing yet, and a client drops its form, with whatever is typed in it,
   * when the settings vanish. Publish them from the start.
   */
  private carryInstanceSettings(before?: ProviderDefinition, after?: ProviderDefinition): void {
    if (!before?.instancePort || !after?.instancePort) return;
    // Moved to another provider, the ID is a new instance with none of the old one's secrets.
    if (before.derivedFromProviderId !== after.derivedFromProviderId) return;
    const previous = this.instanceSettings.get(before.instancePort);
    if (!previous) return;
    this.instanceSettings.seed(after.instancePort, after.instancePort.inheritSettings(previous));
  }

  setRefreshTimeoutMs(refreshTimeoutMs: number | undefined): void {
    this.refreshTimeoutMs = providerRefreshDeadline(refreshTimeoutMs);
    this.diagnosticTimeoutMs = resolveDiagnosticTimeoutMs(undefined, this.refreshTimeoutMs);
  }

  on(event: "change", listener: ProviderSnapshotChangeListener): this {
    this.events.on(event, listener);
    return this;
  }

  off(event: "change", listener: ProviderSnapshotChangeListener): this {
    this.events.off(event, listener);
    return this;
  }

  async shutdown(): Promise<void> {
    this.stop();
    this.remoteModels.close();
    this.destroyed = true;
    this.installationChecks.clear();
    for (const state of this.generation.providerStates.values()) state.discoveryLimit.clearQueue();
    // A running probe stops at its next activity boundary and cleans up what it started, so no
    // provider starts work after its client shuts down.
    await withTimeout(
      Promise.allSettled(this.runningProbes),
      PROBE_SHUTDOWN_GRACE_MS,
      "Provider probes did not stop before shutdown",
    ).catch((error) =>
      this.logger.warn({ err: error }, "Shutting down providers with probes running"),
    );
    // Materialize a client per enabled provider so provider-owned resources
    // (background processes, sockets, etc.) get a chance to release even when
    // a given provider hasn't been touched yet during this daemon's lifetime.
    this.getAgentManagerProviderState();
    await Promise.all([
      shutdownAgentClients(this.ownedClients, this.logger),
      this.catalogCache?.flush(),
    ]);
  }

  destroy(): void {
    this.stop();
    this.remoteModels.close();
    this.destroyed = true;
    this.installationChecks.clear();
    for (const state of this.generation.providerStates.values()) state.discoveryLimit.clearQueue();
    this.catalogs.clear();
    this.targets.clear();
    this.events.removeAllListeners();
  }

  private stop(): void {
    this.destroyed = true;
    this.refreshSchedule?.dispose();
    this.installations.close();
    for (const state of this.generation.providerStates.values()) state.discoveryLimit.clearQueue();
    this.stopped.abort(new Error("Provider snapshot manager stopped"));
  }

  private buildRegistry(
    runtimeSettings: AgentProviderRuntimeSettingsMap | undefined,
    providerOverrides: Record<string, ProviderOverride> | undefined,
    removedProviders = this.removedProviders,
  ): Record<AgentProvider, ProviderDefinition> {
    const registry = buildProviderRegistry(this.logger, {
      openCodeAccountRoot: this.openCodeAccountRoot,
      ompAccountRoot: this.ompAccountRoot,
      copilotAccountRoot: this.copilotAccountRoot,
      codexAccountRoot: this.codexAccountRoot,
      claudeAccountRoot: this.claudeAccountRoot,
      ambleHome: this.ambleHome,
      runtimeSettings,
      providerOverrides,
      pluginProviders: Object.fromEntries(
        Object.entries(this.pluginProviders.definitions()).filter(
          ([provider]) => !removedProviders.has(provider),
        ),
      ),
      workspaceGitService: this.workspaceGitService,
      managedProcesses: this.managedProcesses,
      openCodeBridge: this.openCodeBridge,
      storeInProcessRuntime: this.storeInProcessRuntime,
      movedProviders: this.migratedFeatures.flatMap((feature) =>
        feature.providerIds.map((providerId) => ({ providerId, label: feature.label })),
      ),
      remoteModels: this.remoteModels,
      remoteTerminalHost: this.remoteTerminalHost,
      remoteContextStore: this.remoteContextStore,
      remoteContextAuthority: this.remoteContextAuthority,
      instanceStorage: this.instanceStorage,
      builtinInstanceHooks: this.builtinInstanceHooks,
      isDev: this.isDev,
    });

    for (const [provider, client] of Object.entries(this.extraClients) as Array<
      [AgentProvider, AgentClient]
    >) {
      const definition = registry[provider];
      if (!definition) continue;
      registry[provider] = {
        ...definition,
        catalogRefresh: client.catalogRefresh ?? definition.catalogRefresh,
        createClient: () => client,
        resolveCreateConfig:
          client.resolveCreateConfig?.bind(client) ?? definition.resolveCreateConfig,
        isCreateConfigUnattended:
          client.isCreateConfigUnattended?.bind(client) ?? definition.isCreateConfigUnattended,
        fetchCatalog: (options, _client, context) => client.fetchCatalog(options, context),
        fetchRawCatalog: undefined,
        applyCatalogConfig: undefined,
      };
    }

    return registry;
  }

  private resolveParent(parent: ManagedAgent): AgentCreateConfigParent {
    const definition = this.requireProvider(parent.provider);
    return {
      provider: parent.provider,
      modeId: parent.currentModeId,
      isUnattended: definition.isCreateConfigUnattended({
        modeId: parent.currentModeId,
        // Provider defaults from `config.json` apply to the parent too, so classify on the
        // effective options while the stored overrides stay as they are.
        config: {
          ...parent.config,
          providerOptions: parent.effectiveOptions ?? parent.config.providerOptions,
        },
        controls: parent.controls,
        availableModes: mergeAgentModeMetadata(parent.availableModes, definition.modes),
      }),
    };
  }

  private getSnapshotForTarget(
    target: ProviderSnapshotTarget,
    providers?: AgentProvider[],
  ): ProviderSnapshot {
    const providersToWarm = this.resolveProvidersToWarm(target.snapshotCwd, providers);
    if (providersToWarm.length > 0) {
      void this.warmUp(target, providersToWarm);
    }
    return this.getOrCreateTarget(target.snapshotCwd).snapshot;
  }

  private async getReadyProvider(
    input: ProviderSnapshotProviderOptions,
  ): Promise<ProviderSnapshotEntry> {
    const published = input.wait ? this.publishedReadyEntry(input) : undefined;
    if (published) {
      // Serve the last good catalogue and refresh behind the caller. Starting the provider
      // still checks that it is available.
      void this.warmUpSnapshotForCwd({ cwd: input.cwd, providers: [input.provider] });
      return published;
    }
    const entry = await this.getProvider(input);
    if (!entry.enabled) {
      throw new Error(`Provider '${entry.provider}' is disabled`);
    }
    if (entry.status === "ready") {
      return entry;
    }
    if (entry.status === "error") {
      throw new Error(entry.error ?? `Failed to load provider '${entry.provider}'`);
    }
    throw new Error(`Provider '${entry.provider}' is not available`);
  }

  private publishedReadyEntry(
    input: ProviderSnapshotProviderOptions,
  ): ProviderSnapshotEntry | undefined {
    const { snapshotCwd } = resolveProviderSnapshotTarget(input.cwd);
    const entry = this.targets
      .get(snapshotCwd)
      ?.snapshot.records.find((record) => record.entry.provider === input.provider)?.entry;
    return entry?.enabled && entry.status === "ready" ? entry : undefined;
  }

  private requireProvider(provider: AgentProvider): ProviderDefinition {
    const definition = this.generation.definitions[provider];
    if (!definition) {
      throw new Error(`Provider ${provider} is not configured`);
    }
    return definition;
  }

  private isGeminiConfiguration(provider: string, definition: ProviderDefinition): boolean {
    if (this.pluginProviders.has(provider) || this.providerOverrides?.[provider]?.extends !== "acp")
      return false;
    const command = definition.configuration?.runtimeSettings?.command;
    return isGeminiCommand(command?.mode === "replace" ? command.argv : undefined);
  }

  private cliAccountIdentity(provider: string, definition: ProviderDefinition) {
    const base = definition.derivedFromProviderId ?? provider;
    const configuration = definition.configuration;
    const params = configuration?.providerParams as Record<string, unknown> | undefined;
    if (params?.ambleDirectKey === true) return undefined;
    // A copy set to a saved key or token is not a subscription account, wherever its home is.
    const authMode = configuration?.instance?.instanceSettings?.authMode;
    if ((base === "claude" || base === "codex") && (authMode ?? "subscription") !== "subscription")
      return undefined;
    // A copy with its own folder signs in there, not in the computer's default home.
    if (definition.instancePort?.directory && (base === "claude" || base === "codex"))
      return this.providerCopyIdentity(base, definition);
    const env = { ...process.env, ...configuration?.runtimeSettings?.env };
    if (this.isGeminiConfiguration(provider, definition)) return geminiCliIdentity(env);
    if (base === "claude") return claudeCliIdentity(env);
    if (base === "codex") return codexCliIdentity(env);
    if (base === "copilot") return copilotCliIdentity(env);
    if (!verifiedNativeProfile(provider, params, env)) return undefined;
    const service =
      typeof params?.ambleCliAccountService === "string"
        ? params.ambleCliAccountService
        : undefined;
    if (base === "opencode") return openCodeCliIdentity(env, service);
    if (base === "pi") return piCliIdentity(env, service);
    if (base === "omp")
      return ompCliIdentity(env, service, configuredOmpArgv(configuration?.runtimeSettings));
    return undefined;
  }

  private providerCopy(base: string, definition: ProviderDefinition) {
    const directory = definition.instancePort?.directory;
    if (!directory) return undefined;
    return subscriptionCopy(base, directory, definition.configuration?.instance ?? {});
  }

  private providerCopyIdentity(base: "claude" | "codex", definition: ProviderDefinition) {
    const copy = this.providerCopy(base, definition);
    if (!copy) return undefined;
    // The launch clears ambient credentials, so only the configured environment counts.
    const env = definition.configuration?.runtimeSettings?.env;
    return base === "claude"
      ? claudeCliIdentity({ ...env, CLAUDE_CONFIG_DIR: copy.home })
      : codexCliIdentity({ ...env, CODEX_HOME: copy.home });
  }

  /** Present for provider copies only: switching never moves to one that is not signed in. */
  private providerCopySignIn(provider: string, definition: ProviderDefinition) {
    const copy = this.providerCopy(definition.derivedFromProviderId ?? provider, definition);
    if (!copy) return {};
    void refreshCopySignIn(copy);
    return {
      // Switching asks synchronously: it gets the last answer and starts the next read.
      signedIn: () => {
        void refreshCopySignIn(copy);
        return copySignedIn(copy);
      },
    };
  }

  private async refreshDiagnosticSnapshotEntry(
    provider: AgentProvider,
  ): Promise<ProviderSnapshotEntry> {
    try {
      const target = createGlobalSnapshotTarget();
      await this.refreshProviders(target, [provider], "manual");
      return await this.getProvider({ provider, wait: false });
    } catch (error) {
      return {
        ...this.generation.providerStates.get(provider)!.initial.entry,
        status: "error",
        error: toErrorMessage(error),
      };
    }
  }

  private async getBaseProviderDiagnostic(
    provider: AgentProvider,
    definition: ProviderDefinition,
  ): Promise<string> {
    try {
      const client = this.ensureClient(provider, definition);
      if (client.getDiagnostic) {
        return (
          await withTimeout(
            client.getDiagnostic({
              // The report and the Installation row show one answer for the version.
              inspectInstallation: async () =>
                (await this.installations.inspect(provider, { refresh: true }))?.inspection,
            }),
            this.diagnosticTimeoutMs,
            `Timed out collecting ${definition.label ?? provider} diagnostic after ${
              this.diagnosticTimeoutMs
            }ms`,
          )
        ).diagnostic;
      }
      return formatProviderDiagnostic(definition.label ?? provider, [
        { label: "Diagnostic", value: "No diagnostic available" },
      ]);
    } catch (error) {
      return formatProviderDiagnosticError(definition.label ?? provider, error);
    }
  }

  private initialKeySource(
    provider: AgentProvider,
    overrides: Record<string, ProviderOverride> | undefined,
    params: Record<string, unknown> | undefined,
  ) {
    return params?.ambleDirectKey === true
      ? directKeySource(
          typeof params.ambleDirectKeyProvider === "string"
            ? params.ambleDirectKeyProvider
            : (overrides?.[provider]?.extends ?? ""),
        )
      : undefined;
  }

  private remoteSnapshotFields(override: ProviderOverride | undefined): {
    remoteSourceServerId?: string;
  } {
    return override?.extends === "remote" && override.remoteModels?.[0]
      ? { remoteSourceServerId: override.remoteModels[0].sourceServerId }
      : {};
  }

  private initialProviderState(
    provider: AgentProvider,
    definition: ProviderDefinition,
    overrides: Record<string, ProviderOverride> | undefined,
    discoveryLimit?: LimitFunction,
  ): { initial: ProviderSnapshotRecord; discoveryLimit: LimitFunction } {
    const custom =
      this.pluginProviders.has(provider) ||
      (!BUILTIN_PROVIDER_IDS.includes(provider) && !!overrides?.[provider]?.extends);
    const params = overrides?.[provider]?.params;
    const endpointKey = provider.startsWith("local-") ? localEndpointKey(params) : undefined;
    const keySource = this.initialKeySource(provider, overrides, params);
    return {
      discoveryLimit: discoveryLimit ?? pLimit({ concurrency: 4, rejectOnClear: true }),
      initial: identifyEntry({
        provider,
        ...this.cliAccountIdentity(provider, definition),
        status: definition.enabled ? "loading" : "unavailable",
        enabled: definition.enabled,
        source: custom ? "custom" : "builtin",
        ...(keySource && keySource.agent === overrides?.[provider]?.extends
          ? { directKeySource: keySource.id }
          : {}),
        label: definition.label,
        description: definition.description,
        iconSvg: resolveOpenCodeProfileIconSvg(definition),
        docsUrl: definition.docsUrl,
        ...(endpointKey ? { localEndpointKey: endpointKey } : {}),
        ...this.remoteSnapshotFields(overrides?.[provider]),
        ...(definition.derivedFromProviderId ? { extends: definition.derivedFromProviderId } : {}),
        defaultModeId: definition.defaultModeId ?? null,
        ...(definition.preferredDefault ? { preferredDefault: true } : {}),
        ...(definition.supportsLaunchWrap ? { launchWrap: true } : {}),
      }),
    };
  }

  private createGeneration(
    definitions: Record<AgentProvider, ProviderDefinition>,
    overrides: Record<string, ProviderOverride> | undefined,
  ): RegistryGeneration {
    const order = Object.keys(definitions);
    const providerStates = new Map<
      AgentProvider,
      { initial: ProviderSnapshotRecord; discoveryLimit: LimitFunction }
    >();
    for (const provider of order) {
      const definition = definitions[provider]!;
      const previous = this.generation?.providerStates.get(provider);
      if (this.generation?.definitions[provider] === definition) {
        providerStates.set(provider, previous!);
        continue;
      }
      providerStates.set(
        provider,
        this.initialProviderState(provider, definition, overrides, previous?.discoveryLimit),
      );
    }
    return { definitions, order, providerStates, shownModels: collectShownModels(overrides) };
  }

  /** The record a snapshot publishes: the provider's result with the current shown models. */
  private publishedRecord(record: ProviderSnapshotRecord): ProviderSnapshotRecord {
    const shownModels = this.generation.shownModels.get(record.entry.provider);
    const definition = this.generation.definitions[record.entry.provider];
    const label = definition?.label ?? record.entry.label;
    const description = definition?.description ?? record.entry.description;
    const port = definition?.instancePort;
    const instanceSettings = port ? this.instanceSettings.get(port) : undefined;
    // A disabled provider offers nothing to run.
    const signInCommand = port && definition?.enabled ? this.signInCommands.get(port) : undefined;
    const matchesPublished = (entry: ProviderSnapshotEntry) =>
      isDeepStrictEqual(entry.instanceSettings, instanceSettings) &&
      entry.signInCommand === signInCommand &&
      isDeepStrictEqual(entry.shownModels, shownModels) &&
      entry.label === label &&
      entry.description === description;
    if (matchesPublished(record.entry)) return record;
    const cached = this.shownModelRecords.get(record);
    if (cached && matchesPublished(cached.entry)) return cached;
    const {
      shownModels: _shownModels,
      instanceSettings: _instanceSettings,
      signInCommand: _signInCommand,
      ...entry
    } = record.entry;
    const published = identifyEntry({
      ...entry,
      ...(label !== undefined ? { label } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(shownModels ? { shownModels: [...shownModels] } : {}),
      ...(instanceSettings ? { instanceSettings } : {}),
      ...(signInCommand ? { signInCommand } : {}),
    });
    this.shownModelRecords.set(record, published);
    return published;
  }

  private async warmUp(
    target: ProviderSnapshotTarget,
    providers?: AgentProvider[],
    options: { retryError?: boolean } = {},
  ): Promise<void> {
    const providersToRefresh = providers ?? this.getProviderIds();

    await this.loadProviders({
      snapshotCwd: target.snapshotCwd,
      catalogScope: target.catalogScope,
      providers: providersToRefresh,
      retryError: options.retryError,
    });
  }

  private async refreshProviders(
    target: ProviderSnapshotTarget,
    providers: AgentProvider[],
    reason: RefreshReason,
  ): Promise<void> {
    this.refreshSchedule?.recordRefresh(providers);
    await this.loadProviders({
      snapshotCwd: target.snapshotCwd,
      catalogScope: target.catalogScope,
      providers,
      refresh: reason,
    });
  }

  private resolveProvidersToWarm(cwd: string, providers?: AgentProvider[]): AgentProvider[] {
    this.getOrCreateTarget(cwd);
    // Identity is provider-owned and may change without a daemon config reload.
    return providers ?? this.getProviderIds();
  }

  private async loadProviders(options: ProviderLoadOptions): Promise<void> {
    await Promise.allSettled(
      options.providers.map((provider) => this.loadProvider({ ...options, provider })),
    );
  }

  private loadProvider(options: ProviderLoadOptions & { provider: AgentProvider }): Promise<void> {
    if (this.destroyed || !this.generation.definitions[options.provider]) return Promise.resolve();
    const { bindings } = this.getOrCreateTarget(options.snapshotCwd);
    const previous = bindings.get(options.provider);
    const binding: CatalogBinding = {
      key: previous?.key,
      failure: previous?.failure,
      refresh: strongerRefresh(options.refresh, previous?.refresh),
      retryError: options.retryError || previous?.retryError,
      promise: Promise.resolve(),
    };
    bindings.set(options.provider, binding);
    // Beside the catalogue, not ahead of it: a slow hook never holds up discovery.
    const signIn = this.readSignInCommand(
      options.provider,
      this.generation.definitions[options.provider]!,
    );
    const resolved = this.resolveCatalog(
      { ...options, refresh: binding.refresh, retryError: binding.retryError },
      binding,
    );
    binding.promise = Promise.all([signIn, resolved]).then(() => undefined);
    return binding.promise;
  }

  /**
   * The installation answer is remembered per (base provider, launch command, PATH), so derived
   * profiles share their base CLI's check instead of repeating it. Key-based and local profiles
   * need no CLI check of their own: they only read the base answer (cached or already running)
   * and never start one, unless the caller forces a refresh.
   */
  private installationKey(
    provider: AgentProvider,
    definition: ProviderDefinition,
  ): { key: string; baseId: string; advisory: boolean } {
    const baseId = definition.derivedFromProviderId ?? provider;
    const runtime = definition.configuration?.runtimeSettings;
    const env = runtime?.env as Record<string, string | undefined> | undefined;
    const pick = (name: string): string | undefined => {
      for (const [candidate, value] of Object.entries(env ?? {})) {
        if (candidate.toLowerCase() === name.toLowerCase()) return value;
      }
      return process.env[name] ?? process.env[name === "PATH" ? "Path" : name];
    };
    const params = definition.configuration?.providerParams as Record<string, unknown> | undefined;
    return {
      key: JSON.stringify([baseId, runtime?.command ?? null, pick("PATH"), pick("PATHEXT")]),
      baseId,
      advisory:
        definition.derivedFromProviderId !== null &&
        definition.derivedFromProviderId !== undefined &&
        (params?.ambleDirectKey === true ||
          provider.startsWith("local-") ||
          (params !== undefined && "localModel" in params)),
    };
  }

  /** A disabled or absent CLI has no catalog to request; installation never starts its runtime. */
  private inspectProviderInstallation(
    client: AgentClient,
    definition: ProviderDefinition,
    initial: ProviderSnapshotEntry,
    options: {
      force?: boolean;
      cachedOnly?: boolean;
      trustEarlierAnswer?: boolean;
      ranBefore?: boolean;
    } = {},
  ): ProviderSnapshotRecord | undefined | Promise<ProviderSnapshotRecord | undefined> {
    const inactiveEntry = (installed?: boolean): ProviderSnapshotRecord | undefined => {
      if (installed !== false && definition.enabled) return undefined;
      return identifyEntry({
        ...initial,
        status: "unavailable",
        ...(installed === false ? { notInstalled: true } : this.absenceFields(client)),
      });
    };
    if (!client.checkInstallation) return inactiveEntry();
    const { key, baseId, advisory } = this.installationKey(initial.provider, definition);
    const fromOutcome = (outcome: InstallationOutcome | undefined): boolean | undefined => {
      if (outcome?.state === "missing" && advisory && !this.warnedAdvisoryMissing.has(key)) {
        this.warnedAdvisoryMissing.add(key);
        this.logger.warn(
          { provider: initial.provider, baseProvider: baseId },
          "The base CLI for this key-based or local profile is not installed",
        );
      }
      if (outcome?.state === "installed") return true;
      if (outcome?.state === "missing") return false;
      // A timed-out or failed base check says nothing about this profile; its own catalogue
      // request reports a real problem.
      return undefined;
    };
    if (options.cachedOnly) return inactiveEntry(fromOutcome(this.installationChecks.peek(key)));
    if (advisory && options.force !== true) {
      const observed = this.installationChecks.observe(key);
      return observed instanceof Promise
        ? observed.then((outcome) => inactiveEntry(fromOutcome(outcome)))
        : inactiveEntry(fromOutcome(observed));
    }
    const forced = options.force === true;
    const fresh = this.installationChecks.peek(key);
    const answeredEarlier =
      !forced &&
      options.trustEarlierAnswer === true &&
      (fresh === undefined || fresh.state === "failed");
    const check = this.installationChecks.check(
      key,
      baseId,
      () =>
        runInstallationCheck(client.checkInstallation!(), {
          logger: this.logger,
          provider: initial.provider,
          label: definition.label,
          timeoutMs: Math.min(this.refreshTimeoutMs, INSTALLATION_CHECK_TIMEOUT_CAP_MS),
        }),
      { force: forced },
    );
    // The CLI was found before: refresh that answer without holding the read. A CLI that has
    // since gone is reported by the next read, and starting it fails as unavailable.
    if (answeredEarlier && (options.ranBefore || this.installationChecks.lastInstalled(key))) {
      // A failure is logged by the check and remembered with backoff.
      check.catch(() => {});
      return inactiveEntry(true);
    }
    return check.then(inactiveEntry, (error: unknown) => {
      if (!forced && error instanceof InstallationCheckTimeoutError && error.eventLoopStalled)
        return inactiveEntry(undefined);
      throw error;
    });
  }

  /**
   * Publishes an installation finding as this binding's failure. "superseded" means a newer
   * binding owns the target and the caller should follow it.
   */
  private async applyInstallationInspection(
    inspection: ProviderSnapshotRecord | undefined | Promise<ProviderSnapshotRecord | undefined>,
    binding: CatalogBinding,
    target: { provider: AgentProvider; snapshotCwd: string },
  ): Promise<"proceed" | "stopped" | "superseded"> {
    const installationEntry = inspection instanceof Promise ? await inspection : inspection;
    if (this.targets.get(target.snapshotCwd)?.bindings.get(target.provider) !== binding) {
      return "superseded";
    }
    if (!installationEntry) return "proceed";
    binding.refresh = undefined;
    binding.retryError = undefined;
    binding.key = undefined;
    binding.failure = installationEntry;
    this.publishTargets([target.snapshotCwd]);
    return "stopped";
  }

  private hasSettledCatalog(key: string | undefined, provider: AgentProvider): boolean {
    if (key === undefined) return false;
    const catalog = this.catalogs.get(key)?.get(provider);
    return catalog?.result !== undefined && !catalog.stale && catalog.load === undefined;
  }

  /**
   * A provider that already has a settled catalogue is not re-inspected on every read: at most
   * one background check per remembered-answer lifetime runs, and it withdraws the catalogue if
   * the CLI has vanished.
   */
  private revalidateSettledInstallation(
    client: AgentClient,
    definition: ProviderDefinition,
    initial: ProviderSnapshotEntry,
    target: { provider: AgentProvider; snapshotCwd: string },
  ): void {
    const { key } = this.installationKey(initial.provider, definition);
    if (this.installationChecks.observe(key) !== undefined) return;
    void this.withdrawIfMissing(client, definition, initial, target);
  }

  private async withdrawIfMissing(
    client: AgentClient,
    definition: ProviderDefinition,
    initial: ProviderSnapshotEntry,
    target: { provider: AgentProvider; snapshotCwd: string },
  ): Promise<void> {
    try {
      const entry = await this.inspectProviderInstallation(client, definition, initial);
      if (!entry || this.destroyed) return;
      const latest = this.targets.get(target.snapshotCwd)?.bindings.get(target.provider);
      if (!latest || !this.hasSettledCatalog(latest.key, target.provider)) return;
      latest.refresh = undefined;
      latest.key = undefined;
      latest.failure = entry;
      this.publishTargets([target.snapshotCwd]);
    } catch {
      // A failed or timed-out check is already logged and remembered with backoff.
    }
  }

  /**
   * Installation inspection around catalogue-key resolution. A settled catalogue is not
   * re-inspected on every read, and a key whose catalogue is already known is served as is; a
   * forced refresh always inspects.
   */
  private async resolveCatalogKey(context: {
    client: AgentClient;
    definition: ProviderDefinition;
    initial: ProviderSnapshotEntry;
    binding: CatalogBinding;
    provider: AgentProvider;
    snapshotCwd: string;
    force: boolean;
    catalogOptions: FetchCatalogOptions;
  }): Promise<{ stop: false; key: string } | { stop: "stopped" | "superseded" }> {
    const { client, definition, initial, binding, provider, snapshotCwd, force } = context;
    const target = { provider, snapshotCwd };
    const ranBefore =
      !force && this.catalogCache && !this.hasCatalog(provider)
        ? await this.catalogCache.hasProvider(provider)
        : false;
    const inspect = (options: { force?: boolean; cachedOnly?: boolean }) =>
      this.applyInstallationInspection(
        this.inspectProviderInstallation(client, definition, initial, {
          ...options,
          trustEarlierAnswer: true,
          ranBefore,
        }),
        binding,
        target,
      );
    const settled = !force && definition.enabled && this.hasSettledCatalog(binding.key, provider);
    const first = await inspect(settled ? { cachedOnly: true } : { force });
    if (first !== "proceed") return { stop: first };
    if (settled) this.revalidateSettledInstallation(client, definition, initial, target);
    const sharedKey = client.getCatalogCacheKey
      ? await withTimeout(
          client.getCatalogCacheKey(context.catalogOptions),
          this.refreshTimeoutMs,
          `Timed out resolving ${provider} catalogue key`,
        )
      : await Promise.resolve(undefined);
    const key =
      sharedKey === undefined
        ? targetCatalogKey(snapshotCwd)
        : JSON.stringify(["provider", sharedKey]);
    const known = this.catalogs.get(key)?.get(provider);
    const cached =
      !force && known !== undefined && (known.load !== undefined || (known.result && !known.stale));
    if (settled && !cached) {
      const late = await inspect({ force });
      if (late !== "proceed") return { stop: late };
    }
    return { stop: false, key };
  }

  private async resolveCatalog(
    options: ProviderLoadOptions & { provider: AgentProvider },
    binding: CatalogBinding,
  ): Promise<void> {
    const { provider, snapshotCwd, refresh } = options;
    const definition = this.generation.definitions[provider]!;
    this.getOrCreateTarget(snapshotCwd);
    // Ahead of the catalogue, and for disabled providers too, so every outcome carries the settings
    // and a client can ask for what is missing. Only an instance waits: other providers must not
    // yield before their binding is claimed.
    if (definition.instancePort) await this.readInstanceSettings(provider, definition);
    const initial = this.generation.providerStates.get(provider)!.initial.entry;
    const currentBinding = () => this.targets.get(snapshotCwd)?.bindings.get(provider);
    const catalogOptions = createFetchCatalogOptions(options.catalogScope, refresh === "manual");
    // Only the Settings catalog needs installation state for disabled software.
    // A disabled instance is never resolved: it may be missing the secret a launch needs.
    if (!definition.enabled && (definition.instancePort || catalogOptions.scope !== "global"))
      return;
    const client = this.ensureClient(provider, definition);
    let key: string;
    try {
      const resolved = await this.resolveCatalogKey({
        client,
        definition,
        initial,
        binding,
        provider,
        snapshotCwd,
        force: refresh === "manual",
        catalogOptions,
      });
      if (resolved.stop === "superseded") return currentBinding()?.promise;
      if (resolved.stop) return;
      key = resolved.key;
    } catch (error) {
      return this.recordCatalogResolutionFailure({
        provider,
        snapshotCwd,
        binding,
        currentBinding,
        initial,
        error,
      });
    }
    const saved = await this.savedCatalogRecord({ ...options, key, definition, client, initial });
    // Only the latest key resolution for this target may bind it to a catalogue.
    if (!this.bindResolvedCatalogKey({ binding, currentBinding, key })) {
      return currentBinding()?.promise;
    }
    const catalog = this.bindCatalog(key, provider, saved);
    this.publishTargets([snapshotCwd]);
    // A read that asked for no refresh is answered by a ready catalogue while it reloads.
    const servesLastGood = !refresh && catalog.result?.entry.status === "ready";
    if (refresh !== "manual" && catalog.load) return servesLastGood ? undefined : catalog.load;
    const retryError = options.retryError && catalog.result?.entry.status === "error";
    if (!refresh && catalog.result && !catalog.stale && !retryError) return;
    const effectiveRefresh = strongerRefresh(refresh, catalog.stale);
    const background = effectiveRefresh === "background";
    catalog.stale = undefined;

    const current = catalog;
    const isCurrent = (): boolean =>
      !this.destroyed && this.catalogs.get(key)?.get(provider) === current && current.load === load;
    const load = this.generation.providerStates
      .get(provider)!
      .discoveryLimit(() => {
        if (!isCurrent()) return;
        return this.trackProbe(
          this.refreshProvider({
            cacheKey: key,
            refresh: effectiveRefresh,
            catalogOptions,
            provider,
            definition,
            initial,
            client,
            publish: (entry, { incomplete }) =>
              this.publishResolvedCatalogEntry({
                provider,
                key,
                catalogOptions,
                background,
                current,
                isCurrent,
                entry,
                incomplete,
              }),
          }),
        );
      })
      .finally(() => {
        if (current.load === load) current.load = undefined;
      });
    current.load = load;
    return servesLastGood ? this.refreshBehind(load, provider) : load;
  }

  /** Binds one resolved catalogue entry, unless a background refresh has to keep the last good one. */
  private publishResolvedCatalogEntry(input: {
    provider: AgentProvider;
    key: string;
    catalogOptions: ReturnType<typeof createFetchCatalogOptions>;
    background: boolean;
    current: ProviderCatalog;
    isCurrent: () => boolean;
    entry: ProviderSnapshotEntry;
    incomplete: boolean;
  }): boolean {
    const { provider, key, catalogOptions, background, current, isCurrent, entry, incomplete } =
      input;
    if (!isCurrent()) return false;
    const result = identifyEntry(structuredClone(entry));
    const boundTargets = [...this.targets].flatMap(([cwd, target]) =>
      target.bindings.get(provider)?.key === key ? [cwd] : [],
    );
    const isGlobal =
      catalogOptions.scope === "global" ||
      boundTargets.includes(resolveProviderSnapshotTarget().snapshotCwd);
    if (
      background &&
      current.result &&
      keepsPublishedResult({ published: current.result, next: result, incomplete })
    ) {
      // Only a ready catalogue kept over a failed refresh is worth a warning.
      if (current.result.entry.status === "ready" && (entry.status !== "ready" || incomplete)) {
        this.logger.warn(
          {
            provider,
            target: catalogOptions,
            status: entry.status,
            incomplete,
            error: entry.error,
          },
          "Background provider refresh failed; keeping the last catalogue",
        );
      }
      if (
        isGlobal &&
        (entry.status === "ready" ||
          (entry.status === "unavailable" && current.result.entry.status !== "ready"))
      ) {
        this.usageActivityCache.set(provider, {
          at: Date.now(),
          active: entry.status === "ready",
        });
      }
      return false;
    }
    current.result = result;
    if (isGlobal && (entry.status === "ready" || entry.status === "unavailable")) {
      this.usageActivityCache.set(provider, {
        at: Date.now(),
        active: entry.status === "ready",
      });
    }
    this.publishTargets(boundTargets);
    return true;
  }

  /** Records a failed key resolution on the binding, unless a newer resolution has replaced it. */
  private recordCatalogResolutionFailure(input: {
    provider: AgentProvider;
    snapshotCwd: string;
    binding: CatalogBinding;
    currentBinding: () => CatalogBinding | undefined;
    initial: ProviderSnapshotEntry;
    error: unknown;
  }): Promise<void> | undefined {
    const { snapshotCwd, binding, currentBinding, initial, error } = input;
    if (currentBinding() !== binding) return currentBinding()?.promise;
    binding.refresh = undefined;
    binding.retryError = undefined;
    binding.key = undefined;
    binding.failure = identifyEntry({
      ...initial,
      status: "error",
      error: toErrorMessage(error),
    });
    this.publishTargets([snapshotCwd]);
    return;
  }

  /** Binds a resolved key, unless a newer resolution has replaced this binding. */
  private bindResolvedCatalogKey(input: {
    binding: CatalogBinding;
    currentBinding: () => CatalogBinding | undefined;
    key: string;
  }): boolean {
    const { binding, currentBinding, key } = input;
    if (currentBinding() !== binding) return false;
    binding.refresh = undefined;
    binding.retryError = undefined;
    binding.key = key;
    binding.failure = undefined;
    return true;
  }

  // refreshProvider publishes its own failures, so an unawaited load cannot reject unseen.
  private refreshBehind(load: Promise<void>, provider: AgentProvider): void {
    load.catch((error: unknown) =>
      this.logger.warn({ err: error, provider }, "Failed to refresh provider snapshot"),
    );
  }

  /** The catalogue state for a key, seeded with a saved catalogue when nothing newer exists. */
  private bindCatalog(
    key: string,
    provider: AgentProvider,
    saved: ProviderSnapshotRecord | undefined,
  ): ProviderCatalog {
    let catalogs = this.catalogs.get(key);
    if (!catalogs) {
      catalogs = new Map();
      this.catalogs.set(key, catalogs);
    }
    let catalog = catalogs.get(provider);
    if (!catalog) {
      catalog = {};
      catalogs.set(provider, catalog);
    }
    if (saved && !catalog.result && !catalog.load) {
      catalog.result = saved;
      catalog.stale = "background";
    }
    return catalog;
  }

  /**
   * The catalogue an earlier host run saved, published at once while the first refresh runs.
   * Providers with on-demand catalogues restore theirs inside the refresh instead.
   */
  private async savedCatalogRecord(input: {
    key: string;
    provider: AgentProvider;
    refresh?: RefreshReason;
    definition: ProviderDefinition;
    client: AgentClient;
    initial: ProviderSnapshotEntry;
  }): Promise<ProviderSnapshotRecord | undefined> {
    const { key, provider, refresh, definition, client, initial } = input;
    if (refresh !== undefined || this.catalogs.get(key)?.get(provider)?.result) return undefined;
    if (!this.catalogCache || !definition.enabled) return undefined;
    if ((definition.catalogRefresh ?? "background") !== "background") return undefined;
    const persisted = await this.catalogCache.get(
      provider,
      buildPersistedCatalogKey(key, definition.configuration?.providerOptions),
    );
    if (!persisted) return undefined;
    const catalog = definition.applyCatalogConfig?.(persisted.catalog) ?? persisted.catalog;
    return identifyEntry({
      ...initial,
      supportsMcpServers: client.capabilities.supportsMcpServers,
      defaultModeId:
        catalog.defaultModeId === undefined ? initial.defaultModeId : catalog.defaultModeId,
      status: "ready",
      enabled: true,
      ...(definition.preferredDefault ? { preferredDefault: true } : {}),
      models: normalizeAgentModelCatalog(catalog.models),
      modes: catalog.modes,
      fetchedAt: persisted.fetchedAt,
      stale: true,
    });
  }

  private hasCatalog(provider: AgentProvider): boolean {
    for (const catalogs of this.catalogs.values()) if (catalogs.get(provider)?.result) return true;
    return false;
  }

  /**
   * A provider whose own runtime the host never installed has nothing to offer,
   * so the published entry says so instead of leaving a client to present a
   * failed catalogue as a provider to choose from. The entry itself stays, which
   * keeps the provider's own setup surface and recovery reachable.
   */
  private absenceFields(client: AgentClient): Pick<ProviderSnapshotEntry, "notInstalled"> {
    return { notInstalled: client.isInstalled?.() === false ? true : undefined };
  }

  private trackProbe(probe: Promise<void>): Promise<void> {
    this.runningProbes.add(probe);
    const forget = () => this.runningProbes.delete(probe);
    probe.then(forget, forget);
    return probe;
  }

  private readInstanceSettings(
    provider: AgentProvider,
    definition: ProviderDefinition,
  ): Promise<void> {
    const port = definition.instancePort;
    if (!port) return Promise.resolve();
    const load = async () => {
      try {
        return await port.describeSettings();
      } catch (error) {
        this.logger.warn({ err: error, provider }, "Failed to describe provider instance settings");
        return undefined;
      }
    };
    return this.instanceSettings.read(port, load, () => this.publishTargets(this.targets.keys()));
  }

  /** Omitted when the instance cannot resolve, such as while a required secret is missing. */
  private readSignInCommand(
    provider: AgentProvider,
    definition: ProviderDefinition,
  ): Promise<void> {
    const port = definition.instancePort;
    if (!port || !definition.enabled) return Promise.resolve();
    const load = async () => {
      try {
        return await withTimeout(
          port.signInCommand(),
          this.refreshTimeoutMs,
          `Timed out resolving the ${provider} sign-in command`,
        );
      } catch (error) {
        this.logger.warn({ err: error, provider }, "Failed to resolve provider sign-in command");
        return undefined;
      }
    };
    // Resolving for the command runs provider hooks, which shutdown waits for like a probe.
    return this.trackProbe(
      this.signInCommands.read(port, load, () => this.publishTargets(this.targets.keys())),
    );
  }

  private async refreshProvider(options: {
    cacheKey: string;
    refresh?: RefreshReason;
    catalogOptions: FetchCatalogOptions;
    provider: AgentProvider;
    definition: ProviderDefinition;
    initial: ProviderSnapshotEntry;
    client: AgentClient;
    publish: (entry: ProviderSnapshotEntry, result: { incomplete: boolean }) => boolean;
  }): Promise<void> {
    const {
      cacheKey,
      refresh,
      catalogOptions,
      provider,
      definition,
      initial,
      client,
      publish: setEntry,
    } = options;
    const persistedCacheKey = buildPersistedCatalogKey(
      cacheKey,
      definition.configuration?.providerOptions,
    );
    const applyCatalogConfig = definition.applyCatalogConfig ?? ((catalog) => catalog);

    // Read the capability from the provider's own flags rather than the manifest, so
    // an ACP provider configured through `params.supportsMcpServers` reports the truth.
    // Capabilities are static per adapter, so this is correct on every branch below
    // including the ones where no catalog was fetched.
    const base: ProviderSnapshotEntry = {
      ...initial,
      supportsMcpServers: client.capabilities.supportsMcpServers,
    };

    try {
      const outcome = await runProviderRefreshWithDeadline({
        label: definition.label,
        timeoutMs: this.refreshTimeoutMs,
        signal: this.stopped.signal,
        operation: (context) =>
          this.fetchProviderRefresh({
            context,
            client,
            catalogOptions,
            refresh,
            definition,
            provider,
            persistedCacheKey,
          }),
      });
      if (outcome.kind === "unavailable") {
        setEntry(
          {
            ...base,
            status: "unavailable",
            enabled: true,
            ...this.absenceFields(client),
            ...(base.preferredDefault ? { preferredDefault: false } : {}),
          },
          { incomplete: false },
        );
        return;
      }
      if (outcome.kind === "error") {
        setEntry(
          {
            ...base,
            status: "error",
            enabled: true,
            ...this.absenceFields(client),
            ...(base.preferredDefault ? { preferredDefault: false } : {}),
            error: outcome.message,
          },
          { incomplete: false },
        );
        return;
      }
      if (outcome.kind === "hydrated") {
        const { persisted } = outcome;
        const hydratedCatalog = applyCatalogConfig(persisted.catalog);
        setEntry(
          {
            ...base,
            defaultModeId:
              hydratedCatalog.defaultModeId === undefined
                ? base.defaultModeId
                : hydratedCatalog.defaultModeId,
            status: "ready",
            enabled: true,
            ...(definition.preferredDefault ? { preferredDefault: true } : {}),
            models: normalizeAgentModelCatalog(hydratedCatalog.models),
            modes: hydratedCatalog.modes,
            fetchedAt: persisted.fetchedAt,
          },
          { incomplete: false },
        );
        return;
      }

      const { rawCatalog, discovered, binaryFingerprint } = outcome;
      const configuredCatalog = applyCatalogConfig(rawCatalog);
      const models = normalizeAgentModelCatalog(configuredCatalog.models);
      if (models.length !== configuredCatalog.models.length) {
        this.logger.warn(
          { provider, discardedRows: configuredCatalog.models.length - models.length },
          "Provider catalog contains repeated model IDs; retaining the first definition",
        );
      }
      const fetchedAt = new Date().toISOString();
      setEntry(
        {
          ...base,
          defaultModeId:
            configuredCatalog.defaultModeId === undefined
              ? base.defaultModeId
              : configuredCatalog.defaultModeId,
          status: "ready",
          enabled: true,
          ...(definition.preferredDefault ? { preferredDefault: true } : {}),
          models,
          modes: configuredCatalog.modes,
          fetchedAt,
        },
        { incomplete: configuredCatalog.incomplete === true },
      );
      this.cacheFetchedCatalog({
        provider,
        persistedCacheKey,
        fetchedAt,
        binaryFingerprint,
        discovered,
        rawCatalog,
      });
    } catch (error) {
      const emitted = setEntry(
        {
          ...base,
          status: "error",
          enabled: true,
          ...this.absenceFields(client),
          ...(base.preferredDefault ? { preferredDefault: false } : {}),
          error: toErrorMessage(error),
        },
        { incomplete: false },
      );
      if (emitted) {
        this.logger.warn(
          { err: error, provider, target: catalogOptions },
          "Failed to refresh provider snapshot",
        );
      }
    }
  }

  private cacheFetchedCatalog(input: {
    provider: AgentProvider;
    persistedCacheKey: string;
    fetchedAt: string;
    binaryFingerprint: string | undefined;
    discovered: boolean;
    rawCatalog: AgentProviderCatalog;
  }): void {
    const { provider, persistedCacheKey, fetchedAt, binaryFingerprint, discovered, rawCatalog } =
      input;
    if (!this.catalogCache || !discovered || rawCatalog.incomplete === true) return;
    this.catalogCache.set(provider, persistedCacheKey, {
      fetchedAt,
      ...(binaryFingerprint ? { binaryFingerprint } : {}),
      catalog: {
        models: normalizeAgentModelCatalog(rawCatalog.models),
        modes: rawCatalog.modes,
        ...(rawCatalog.defaultModeId !== undefined
          ? { defaultModeId: rawCatalog.defaultModeId }
          : {}),
      },
    });
  }

  /** Checks availability and fetches a catalogue inside a deadline-guarded refresh. */
  private async fetchProviderRefresh(input: {
    context: ProviderRefreshContext;
    client: AgentClient;
    catalogOptions: FetchCatalogOptions;
    refresh?: RefreshReason;
    definition: ProviderDefinition;
    provider: AgentProvider;
    persistedCacheKey: string;
  }) {
    const { context, client, catalogOptions, refresh, definition, provider, persistedCacheKey } =
      input;
    const refreshMode = definition.catalogRefresh ?? "background";
    const availability = await context.runActivity("availability", () =>
      raceProviderRefreshAbort(
        context.signal,
        checkClientAvailability(client, context.signal, catalogOptions),
      ),
    );
    if (availability.status === "unavailable") {
      return { kind: "unavailable" as const };
    }
    if (availability.status === "error") {
      return { kind: "error" as const, message: availability.message };
    }

    if (!refresh && refreshMode === "on_demand" && this.catalogCache) {
      const persisted = await this.catalogCache.get(provider, persistedCacheKey);
      if (persisted) {
        const currentFingerprint = await context.runActivity("binary-fingerprint", () =>
          raceProviderRefreshAbort(
            context.signal,
            client.getCatalogBinaryFingerprint?.(catalogOptions) ?? Promise.resolve(undefined),
          ),
        );
        const fingerprintMatches =
          !persisted.binaryFingerprint ||
          !currentFingerprint ||
          persisted.binaryFingerprint === currentFingerprint;
        if (fingerprintMatches) {
          return { kind: "hydrated" as const, persisted };
        }
      }
    }

    const rawResult = definition.fetchRawCatalog
      ? await definition.fetchRawCatalog(catalogOptions, client, context)
      : {
          catalog: await definition.fetchCatalog(catalogOptions, client, context),
          discovered: true,
        };
    const binaryFingerprint =
      this.catalogCache &&
      rawResult.discovered &&
      rawResult.catalog.incomplete !== true &&
      refreshMode === "on_demand"
        ? await context
            .runActivity("binary-fingerprint", () =>
              raceProviderRefreshAbort(
                context.signal,
                client.getCatalogBinaryFingerprint?.(catalogOptions) ?? Promise.resolve(undefined),
              ),
            )
            .catch(() => undefined)
        : undefined;
    return {
      kind: "fetched" as const,
      rawCatalog: rawResult.catalog,
      discovered: rawResult.discovered,
      binaryFingerprint,
    };
  }

  private publishTargets(cwds: Iterable<string>): void {
    if (this.destroyed) return;
    const transitions: ProviderSnapshotTransition[] = [];
    for (const cwd of cwds) {
      const target = this.targets.get(cwd)!;
      const records = this.generation.order.map((provider) => {
        const binding = target.bindings.get(provider);
        const result = binding?.key
          ? this.catalogs.get(binding.key)?.get(provider)?.result
          : undefined;
        return this.publishedRecord(
          binding?.failure ?? result ?? this.generation.providerStates.get(provider)!.initial,
        );
      });
      const previous = target.snapshot;
      if (sameSnapshotRecords(previous.records, records)) continue;
      const current = { cwd, records };
      target.snapshot = current;
      transitions.push({ previous, current });
    }
    for (const transition of transitions) {
      for (const listener of this.events.listeners("change")) {
        try {
          listener(transition);
        } catch (error) {
          this.logger.error(
            { err: error, cwd: transition.current.cwd },
            "Provider snapshot subscriber failed",
          );
        }
      }
    }
  }

  private getOrCreateTarget(cwd: string): Target {
    let target = this.targets.get(cwd);
    if (!target) {
      target = {
        bindings: new Map(),
        readers: 0,
        snapshot: {
          cwd,
          records: this.generation.order.map((provider) =>
            this.publishedRecord(this.generation.providerStates.get(provider)!.initial),
          ),
        },
      };
      this.targets.set(cwd, target);
    }
    return target;
  }

  private getProviderIds(): AgentProvider[] {
    return [...this.generation.order];
  }

  private getBackgroundRefreshProviderIds(): AgentProvider[] {
    return this.generation.order.filter((provider) => {
      const definition = this.generation.definitions[provider]!;
      return definition.enabled && (definition.catalogRefresh ?? "background") === "background";
    });
  }

  private resolveRefreshProviders(providers?: AgentProvider[]): AgentProvider[] | undefined {
    if (!providers || providers.length === 0) {
      return undefined;
    }

    const providerIds = new Set(this.getProviderIds());
    return Array.from(new Set(providers)).filter((provider) => providerIds.has(provider));
  }
}

export function resolveSnapshotCwd(cwd?: string | null): string {
  const trimmed = cwd?.trim();
  if (!trimmed) {
    return homedir();
  }
  let expanded =
    trimmed === "~" || trimmed.startsWith("~/") ? `${homedir()}${trimmed.slice(1)}` : trimmed;
  if (process.platform === "win32" && /^[A-Za-z]:$/.test(expanded)) {
    expanded = `${expanded}\\`;
  }
  let resolved = resolve(expanded);
  if (process.platform === "win32" && /^[A-Za-z]:$/.test(resolved)) {
    resolved = `${resolved}\\`;
  }
  return resolved;
}

/** Catalogue key for a provider without a shared cache key; pruning evicts by the same key. */
function targetCatalogKey(cwd: string): string {
  return JSON.stringify(["target", cwd]);
}

function resolveProviderSnapshotTarget(cwd?: string | null): ProviderSnapshotTarget {
  const trimmed = cwd?.trim();
  if (!trimmed) {
    return createGlobalSnapshotTarget();
  }
  return createWorkspaceSnapshotTarget(resolveSnapshotCwd(trimmed));
}

function createGlobalSnapshotTarget(): ProviderSnapshotTarget {
  return {
    snapshotCwd: GLOBAL_PROVIDER_SNAPSHOT_KEY,
    catalogScope: { scope: "global" },
  };
}

function createWorkspaceSnapshotTarget(cwd: string): ProviderSnapshotTarget {
  const snapshotCwd = resolveSnapshotCwd(cwd);
  return {
    snapshotCwd,
    catalogScope: { scope: "workspace", cwd: snapshotCwd },
  };
}

function buildPersistedCatalogKey(
  cacheKey: string,
  providerOptions: ProviderOptions | undefined,
): string {
  if (!providerOptions || Object.keys(providerOptions).length === 0) {
    return cacheKey;
  }
  return JSON.stringify([cacheKey, canonicalizeForCacheKey(providerOptions)]);
}

function canonicalizeForCacheKey(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForCacheKey(item));
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeForCacheKey(entry);
      }
    }
    return sorted;
  }
  return value;
}

function createFetchCatalogOptions(
  scope: ProviderCatalogScope,
  force: boolean,
): FetchCatalogOptions {
  return scope.scope === "global"
    ? { scope: "global", force }
    : { scope: "workspace", cwd: scope.cwd, force };
}

export function isGlobalProviderSnapshotKey(cwd: string): boolean {
  return cwd === GLOBAL_PROVIDER_SNAPSHOT_KEY;
}

function collectShownModels(
  overrides: Record<string, ProviderOverride> | undefined,
): Map<AgentProvider, readonly string[]> {
  const shownModels = new Map<AgentProvider, readonly string[]>();
  for (const [provider, override] of Object.entries(overrides ?? {})) {
    const unique = [...new Set(override.shownModels ?? [])];
    if (unique.length > 0) shownModels.set(provider, unique);
  }
  return shownModels;
}

export function identifyEntry(entry: ProviderSnapshotEntry): ProviderSnapshotRecord {
  const { fetchedAt: _fetchedAt, ...content } = entry;
  const contentHash = createHash("sha256")
    .update(JSON.stringify(["paseo.provider-result/1", content]))
    .digest("base64url");
  return { entry, contentHash };
}

/**
 * A background result replaces neither unchanged content nor a ready catalogue with a result that
 * is not ready or is incomplete. Providers report a failed startup probe as unavailable, so it
 * counts as transient too.
 */
function keepsPublishedResult(options: {
  published: ProviderSnapshotRecord;
  next: ProviderSnapshotRecord;
  incomplete: boolean;
}): boolean {
  const { published, next, incomplete } = options;
  // A saved catalogue yields to a provider that is no longer available.
  if (published.entry.stale && next.entry.status === "unavailable") return false;
  return (
    published.contentHash === next.contentHash ||
    (published.entry.status === "ready" && (next.entry.status !== "ready" || incomplete))
  );
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === "string" && error) {
    return error;
  }
  return "Unknown error";
}

function formatProviderStatus(entry: ProviderSnapshotEntry): string {
  if (entry.status === "ready") return "Ready";
  if (entry.status === "error") return `Error: ${entry.error ?? "Unknown error"}`;
  if (entry.status === "unavailable") return "Unavailable";
  return "Loading";
}

export function sameSnapshotRecords(
  previous: readonly ProviderSnapshotRecord[],
  current: readonly ProviderSnapshotRecord[],
): boolean {
  return (
    previous.length === current.length &&
    previous.every((before, index) => {
      const after = current[index]!;
      return (
        before === after ||
        (before.entry.provider === after.entry.provider &&
          before.contentHash === after.contentHash &&
          before.entry.fetchedAt === after.entry.fetchedAt)
      );
    })
  );
}

function verifiedNativeProfile(
  provider: string,
  params: Record<string, unknown> | undefined,
  env: NodeJS.ProcessEnv,
): boolean {
  return (
    provider.startsWith("cli-account-") &&
    params?.ambleCliAccount === true &&
    params.ambleCliAccountVerified === true &&
    env.LYRE_NATIVE_ACCOUNT_VERIFIED === "1"
  );
}
function configuredOmpArgv(
  settings: AgentProviderRuntimeSettingsMap[string] | undefined,
): readonly string[] {
  const command = settings?.command;
  if (command?.mode === "replace") return command.argv;
  if (command?.mode === "append") return ["omp", ...(command.args ?? [])];
  return ["omp"];
}
