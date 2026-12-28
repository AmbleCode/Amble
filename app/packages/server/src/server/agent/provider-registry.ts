// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";
import {
  prepareAgyInstructions,
  prepareGrokInstructions,
} from "../../features/providers/provider-instruction-delivery/index.js";
import { isGrokAcpCommand } from "./providers/grok-acp-command.js";
import { DerivedAgentClient } from "./providers/derived-plugin-agent.js";
import type { Logger } from "pino";
import type { DerivableAdapter, ProviderDerivationState } from "@getpaseo/plugin/server/provider";
import { resolveHostDistribution } from "../../features/host-presence/host-distribution/index.js";
import { nativeContinuationOptions } from "../../features/providers/provider-keys/index.js";
import type { CodexContinuationResolver } from "./providers/codex/index.js";
import type { ProviderOptions } from "@getpaseo/protocol/agent-types";
import type { ProviderInstanceHooks } from "@getpaseo/plugin/server/provider";
import {
  applyInstanceRuntime,
  createInProcessInstancePort,
  createInstanceRuntimeClient,
  type CreateProviderInstancePortInput,
  type ProviderInstanceOverride,
  type ProviderInstancePort,
  type ProviderInstanceRuntime,
  type ProviderInstanceStorage,
} from "./provider-instances/index.js";
import { z } from "zod";

import type {
  AgentClient,
  AgentCreateConfigUnattendedInput,
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
  AgentSessionConfig,
  AgentSession,
  FetchCatalogOptions,
  ProviderRefreshContext,
  ProviderCatalog,
  ResolveAgentCreateConfigInput,
  ResolveAgentCreateConfigResult,
  ResolveAgentDefaultModeInput,
} from "./agent-sdk-types.js";
import {
  isDefaultAgentCreateConfigUnattended,
  resolveDefaultAgentCreateConfig,
} from "./create-agent-mode.js";
import { normalizeAgentModelDefinition } from "./agent-sdk-types.js";
import { runProviderRefreshActivity } from "./provider-refresh-deadline.js";
import type { WorkspaceGitService } from "../workspace-git-service.js";
import type { ManagedProcessRegistry } from "../managed-processes/managed-processes.js";
import type {
  AgentProviderRuntimeSettingsMap,
  ProviderOverride,
  ProviderProfileModel,
  ProviderRuntimeSettings,
} from "./provider-launch-config.js";
import {
  OPENROUTER_ROUTING_ENV,
  normalizeOpenRouterRoutingConfig,
} from "@getpaseo/protocol/provider-config";
import { ClaudeAgentClient, type ClaudeContinuationResolver } from "./providers/claude/index.js";
import { CodexAppServerAgentClient } from "./providers/codex-app-server-agent.js";
import type { CopilotContinuationResolver } from "./providers/copilot/index.js";
import { CopilotACPAgentClient } from "./providers/copilot-acp-agent.js";
import { CursorACPAgentClient } from "./providers/cursor-acp-agent.js";
import { GenericACPAgentClient } from "./providers/generic-acp-agent.js";
import { GeminiACPAgentClient, geminiHome, isGeminiCommand } from "./providers/gemini/index.js";
import { KimiACPAgentClient } from "../../features/agent-session/agent-mode-guard/kimi/index.js";
import { KiroACPAgentClient } from "./providers/kiro-acp-agent.js";
import {
  resolveRemoteProvider,
  type RemoteModelBroker,
  type RemoteTerminalHost,
  type RemoteContextAuthority,
  type RemoteContextStore,
} from "../../features/models/remote-models/index.js";
import type { RemoteModelInput, RemoteModelOutput } from "@getpaseo/protocol/remote-models";
import { OpenCodeRuntimeClient } from "./providers/opencode/runtime-client.js";
import type { OpenCodeBridge } from "./providers/opencode/bridge.js";
import type {
  OpenCodeContinuationResolver,
  OpenCodeSnapshotLinker,
} from "./providers/opencode/index.js";
import { OmpAgentClient, type OmpContinuationResolver } from "./providers/omp/index.js";
import type { OmpRuntime } from "./providers/omp/runtime.js";
import { PiRpcAgentClient, type PiContinuationResolver } from "./providers/pi/index.js";
import { TraeACPAgentClient } from "./providers/trae-acp-agent.js";
import { MockLoadTestAgentClient } from "./providers/mock-load-test-agent.js";
import { MockSlowProviderClient } from "./providers/mock-slow-provider.js";
import {
  StoreInProcessAgentClient,
  resolveStoreInferenceEndpoint,
  type StoreInProcessRuntime,
} from "./providers/store-in-process/index.js";
import { ClaudeProviderOptionsSchema } from "./providers/claude/options.js";
import { CodexProviderOptionsSchema } from "./providers/codex/options.js";
import { OpenCodeProviderOptionsSchema } from "./providers/opencode/options.js";
import { validateProviderOptions, mergeProviderOptions } from "./provider-options.js";
import { mapPersistenceHandle, wrapSessionProvider } from "./provider-session-mapping.js";
import { parseSavedLocalModel } from "../../features/models/local-model/index.js";
import { PiProviderOptionsSchema } from "./providers/pi/options.js";
import { OmpProviderOptionsSchema } from "./providers/omp/provider-config.js";
import { ACPProviderOptionsSchema } from "./providers/acp-options.js";
export { wrapSessionProvider };
import { convertLegacyOptions } from "./option-controls.js";
import {
  AGENT_PROVIDER_DEFINITIONS,
  BUILTIN_PROVIDER_IDS,
  DEV_AGENT_PROVIDER_DEFINITIONS,
  getAgentProviderDefinition,
  type AgentProviderDefinition,
} from "@getpaseo/protocol/provider-manifest";

function isNonEmptyStringArray(value: string[]): value is [string, ...string[]] {
  return value.length > 0;
}

export type { AgentProviderDefinition };

export { AGENT_PROVIDER_DEFINITIONS, getAgentProviderDefinition };

export interface ProviderDefinition extends AgentProviderDefinition {
  /** Allows ownership checks even when the profile has no active client. */
  nativeSessionStoreKey?: AgentClient["nativeSessionStoreKey"];
  /** Effective inputs after overrides and inheritance; plugin registrations are owned separately. */
  configuration: Omit<
    ResolvedProvider,
    "createBaseClient" | "contract" | "instancePort" | "retireBaseClient"
  > | null;
  iconSvg?: string;
  enabled: boolean;
  /**
   * The id of another *registered* provider this one extends (e.g. a Z.AI
   * profile that extends "claude"). null for built-in providers and for
   * generic ACP providers (which only extend the literal "acp" sentinel).
   */
  derivedFromProviderId: string | null;
  optionsSchema: z.ZodType<ProviderOptions>;
  supportsLaunchWrap: boolean;
  validateOptions: (options: ProviderOptions | undefined) => ProviderOptions | undefined;
  applyOptions: (
    config: AgentSessionConfig,
    options: ProviderOptions | undefined,
  ) => AgentSessionConfig;
  /** Resolves how this instance launches and owns its secrets and files. */
  instancePort?: ProviderInstancePort;
  /**
   * The settings a launch of this provider uses: what the user configured plus what the instance
   * adds. Rejects when the instance cannot resolve (a missing secret), so no caller falls back to
   * the ambient environment. Clients and usage discovery launch from the same answer.
   */
  launchRuntimeSettings: () => Promise<ProviderRuntimeSettings | undefined>;
  createClient: (logger: Logger) => AgentClient;
  resolveCreateConfig: (input: ResolveAgentCreateConfigInput) => ResolveAgentCreateConfigResult;
  isCreateConfigUnattended: (input: AgentCreateConfigUnattendedInput) => boolean;
  /**
   * Single catalog discovery call used by ProviderSnapshotManager. Should spawn
   * at most one provider runtime process and return both models and modes.
   */
  fetchCatalog: (
    options: FetchCatalogOptions,
    client?: AgentClient,
    context?: ProviderRefreshContext,
  ) => Promise<ProviderCatalog>;
  /**
   * Discovers the provider's raw catalog before applying static config overlays
   * (`models`, `additionalModels`, mode icons/colors). `discovered: false` indicates
   * the catalog came purely from static config without invoking the provider runtime.
   */
  fetchRawCatalog?: (
    options: FetchCatalogOptions,
    client?: AgentClient,
    context?: ProviderRefreshContext,
  ) => Promise<{ catalog: ProviderCatalog; discovered: boolean }>;
  /** Applies static provider config overlays (`models`, `additionalModels`, mode metadata). */
  applyCatalogConfig?: (catalog: ProviderCatalog) => ProviderCatalog;
}

export interface RegisteredProviderDefinition extends AgentProviderDefinition {
  requiresConfiguration?: boolean;
  iconSvg?: string;
  supportsLaunchWrap: boolean;
  /** Present when instances of this provider are configurable (it declares instance hooks). */
  createInstancePort?: (input: CreateProviderInstancePortInput) => ProviderInstancePort;
  createClient: (logger: Logger, runtimeSettings?: ProviderRuntimeSettings) => AgentClient;
  /**
   * Release a client that an instance's new runtime replaced, once nothing runs on it. Absent for
   * providers whose clients hold nothing to release.
   */
  retireClient?: (client: AgentClient) => void;
  /** Build on a built-in adapter; the plugin supplies its environment and catalogue. */
  derive?: HostProviderDerivation;
}

/** The host-side view of a derivation: the plugin runtime supplies the daemon context. */
export interface HostProviderDerivation {
  from: DerivableAdapter;
  resolve(): Promise<ProviderDerivationState>;
}

/** A feature moved to a plugin: until its owner runs, the provider shows an install state. */
export interface MovedProviderPlaceholder {
  providerId: string;
  label: string;
}

export interface BuildProviderRegistryOptions {
  pluginProviders?: Record<string, RegisteredProviderDefinition>;
  /** Instance hooks of built-in providers, by provider id. */
  builtinInstanceHooks?: Record<string, ProviderInstanceHooks>;
  /** Where instance directories and secrets live. Without it, instances are not configurable. */
  instanceStorage?: ProviderInstanceStorage;
  /** Providers whose host implementation moved to a plugin; see plugins/migrated-features.ts. */
  movedProviders?: readonly MovedProviderPlaceholder[];
  openCodeAccountRoot?: string;
  resolveOpenCodeContinuation?: OpenCodeContinuationResolver;
  linkOpenCodeSnapshot?: OpenCodeSnapshotLinker;
  ompAccountRoot?: string;
  copilotAccountRoot?: string;
  resolveCopilotContinuation?: CopilotContinuationResolver;
  codexAccountRoot?: string;
  claudeAccountRoot?: string;
  ambleHome?: string;
  resolvePiContinuation?: PiContinuationResolver;
  resolveOmpContinuation?: OmpContinuationResolver;
  resolveClaudeContinuation?: ClaudeContinuationResolver;
  resolveCodexContinuation?: CodexContinuationResolver;
  runtimeSettings?: AgentProviderRuntimeSettingsMap;
  providerOverrides?: Record<string, ProviderOverride>;
  workspaceGitService?: Pick<WorkspaceGitService, "resolveRepoRoot">;
  managedProcesses?: ManagedProcessRegistry;
  isDev?: boolean;
  ompRuntime?: OmpRuntime;
  openCodeBridge?: OpenCodeBridge;
  storeInProcessRuntime?: StoreInProcessRuntime;
  remoteModels?: RemoteModelBroker<RemoteModelInput, RemoteModelOutput>;
  remoteTerminalHost?: RemoteTerminalHost;
  remoteContextStore?: RemoteContextStore;
  remoteContextAuthority?: RemoteContextAuthority;
}

interface ProviderClientFactoryOptions extends Pick<
  BuildProviderRegistryOptions,
  | "workspaceGitService"
  | "managedProcesses"
  | "ompRuntime"
  | "storeInProcessRuntime"
  | "resolveCodexContinuation"
  | "resolveClaudeContinuation"
  | "resolvePiContinuation"
  | "resolveOmpContinuation"
  | "resolveCopilotContinuation"
  | "resolveOpenCodeContinuation"
  | "linkOpenCodeSnapshot"
> {
  openCodeBridge?: OpenCodeBridge;
  providerParams?: unknown;
  localModel?: ReturnType<typeof parseSavedLocalModel>;
  customProvider?: {
    id: string;
    label: string;
    extends: string;
  };
}

type ProviderClientFactory = (
  logger: Logger,
  runtimeSettings?: ProviderRuntimeSettings,
  options?: ProviderClientFactoryOptions,
) => AgentClient;

interface ResolvedProvider {
  definition: AgentProviderDefinition;
  runtimeSettings?: ProviderRuntimeSettings;
  profileModels: ProviderProfileModel[];
  additionalModels: ProviderProfileModel[];
  profileModelsAreAdditive: boolean;
  enabled: boolean;
  derivedFromProviderId: string | null;
  /** Resolved from the provider override, never inferred from its chosen ID. */
  remoteModel?: boolean;
  /** Positive host-private claim: this adapter consumes managed harness bindings. */
  supportsHarnessExperiments?: boolean;
  providerParams?: unknown;
  providerOptions?: ProviderOptions;
  instance?: ProviderInstanceOverride;
  instancePort?: ProviderInstancePort;
  /** `settings` are the effective launch settings: configured ones plus what the instance added. */
  createBaseClient: (logger: Logger, settings?: ProviderRuntimeSettings) => AgentClient;
  retireBaseClient?: (client: AgentClient) => void;
  contract: ProviderContract;
}

interface ProviderContract {
  optionsSchema: z.ZodType<ProviderOptions>;
  /** Sessions spawn their harness behind an `agent.open.before` wrap. */
  supportsLaunchWrap?: boolean;
}

const EmptyProviderOptionsSchema: z.ZodType<ProviderOptions> = z.object({}).strict();

// Every built-in provider that starts a local harness honors a wrap; the mock providers start none.
const PROVIDER_CONTRACTS: Record<string, ProviderContract> = {
  claude: {
    optionsSchema: ClaudeProviderOptionsSchema,
    supportsLaunchWrap: true,
  },
  codex: {
    optionsSchema: CodexProviderOptionsSchema,
    supportsLaunchWrap: true,
  },
  copilot: {
    optionsSchema: EmptyProviderOptionsSchema,
    supportsLaunchWrap: true,
  },
  opencode: {
    optionsSchema: OpenCodeProviderOptionsSchema,
    supportsLaunchWrap: true,
  },
  pi: {
    optionsSchema: PiProviderOptionsSchema,
    supportsLaunchWrap: true,
  },
  omp: {
    optionsSchema: OmpProviderOptionsSchema,
    supportsLaunchWrap: true,
  },
};

const UNSUPPORTED_PROVIDER_CONTRACT: ProviderContract = {
  optionsSchema: EmptyProviderOptionsSchema,
};

// A user-defined ACP provider is a local command, which starts behind the wrap.
const CUSTOM_ACP_PROVIDER_CONTRACT: ProviderContract = {
  optionsSchema: ACPProviderOptionsSchema,
  supportsLaunchWrap: true,
};

function nativeServiceRuntime(
  settings: ProviderRuntimeSettings | undefined,
  raw: unknown,
): ProviderRuntimeSettings {
  const params = raw as Record<string, unknown> | undefined;
  const service =
    typeof params?.ambleCliAccountService === "string"
      ? params.ambleCliAccountService
      : settings?.env?.LYRE_NATIVE_ACCOUNT_SERVICE;
  const verified =
    params?.ambleCliAccount === true &&
    params.ambleCliAccountVerified === true &&
    settings?.env?.LYRE_NATIVE_ACCOUNT_VERIFIED === "1";
  return {
    ...settings,
    env: {
      ...settings?.env,
      LYRE_NATIVE_ACCOUNT_SERVICE: service ?? "",
      LYRE_NATIVE_ACCOUNT_VERIFIED: verified ? "1" : "",
    },
  };
}
const PROVIDER_CLIENT_FACTORIES: Record<string, ProviderClientFactory> = {
  claude: (logger, runtimeSettings, options) =>
    new ClaudeAgentClient({
      resolveContinuation: options?.resolveClaudeContinuation,
      logger,
      runtimeSettings,
    }),
  codex: (logger, runtimeSettings, options) =>
    new CodexAppServerAgentClient(logger, runtimeSettings, {
      workspaceGitService: options?.workspaceGitService,
      customProvider: options?.customProvider,
      resolveContinuation: options?.resolveCodexContinuation,
    }),
  copilot: (logger, runtimeSettings, options) =>
    new CopilotACPAgentClient({
      logger,
      runtimeSettings,
      selectedAccountHome:
        (options?.providerParams as { ambleCliAccount?: boolean } | undefined)?.ambleCliAccount ===
        true
          ? runtimeSettings?.env?.COPILOT_HOME
          : undefined,
      continuationResolver: options?.resolveCopilotContinuation,
    }),
  cursor: (logger, runtimeSettings) =>
    new CursorACPAgentClient({
      logger,
      command: getCursorACPCommand(runtimeSettings),
      env: runtimeSettings?.env,
    }),
  opencode: (logger, runtimeSettings, options) =>
    new OpenCodeRuntimeClient(logger, runtimeSettings, {
      managedProcesses: options?.managedProcesses,
      bridge: options?.openCodeBridge,
      localModel: options?.localModel ?? undefined,
      continuationResolver: options?.resolveOpenCodeContinuation,
      snapshotLinker: options?.linkOpenCodeSnapshot,
    }),
  pi: (logger, runtimeSettings, options) =>
    new PiRpcAgentClient({
      logger,
      runtimeSettings: nativeServiceRuntime(runtimeSettings, options?.providerParams),
      providerParams: adapterProviderParams(options?.providerParams),
      resolveContinuation: options?.resolvePiContinuation,
    }),
  omp: (logger, runtimeSettings, options) =>
    new OmpAgentClient({
      logger,
      runtimeSettings: nativeServiceRuntime(runtimeSettings, options?.providerParams),
      providerParams: adapterProviderParams(options?.providerParams),
      runtime: options?.ompRuntime,
      resolveContinuation: options?.resolveOmpContinuation,
    }),
  mock: (logger) => new MockLoadTestAgentClient(logger),
  "mock-slow": () => new MockSlowProviderClient(),
};

function getCursorACPCommand(
  runtimeSettings: ProviderRuntimeSettings | undefined,
): [string, ...string[]] {
  if (
    runtimeSettings?.command?.mode === "replace" &&
    isNonEmptyStringArray(runtimeSettings.command.argv)
  ) {
    return runtimeSettings.command.argv;
  }

  return ["cursor-agent", "acp"];
}

function getProviderClientFactory(provider: string): ProviderClientFactory {
  const factory = PROVIDER_CLIENT_FACTORIES[provider];
  if (!factory) {
    throw new Error(`No provider client factory registered for '${provider}'`);
  }
  return factory;
}

function toRuntimeSettings(override?: ProviderOverride): ProviderRuntimeSettings | undefined {
  if (
    !override?.command &&
    !override?.env &&
    !override?.disallowedTools &&
    !override?.openRouterRouting
  ) {
    return undefined;
  }

  return {
    command: override.command
      ? {
          mode: "replace",
          argv: override.command,
        }
      : undefined,
    env:
      override.env || override.openRouterRouting
        ? {
            ...override.env,
            ...(override.openRouterRouting
              ? {
                  [OPENROUTER_ROUTING_ENV]: JSON.stringify(
                    normalizeOpenRouterRoutingConfig(override.openRouterRouting),
                  ),
                }
              : {}),
          }
        : undefined,
    disallowedTools: override.disallowedTools,
  };
}

function mergeRuntimeSettings(
  base: ProviderRuntimeSettings | undefined,
  override: ProviderRuntimeSettings | undefined,
): ProviderRuntimeSettings | undefined {
  if (!base && !override) {
    return undefined;
  }

  return {
    command: override?.command ?? base?.command,
    env:
      base?.env || override?.env
        ? {
            ...base?.env,
            ...override?.env,
          }
        : undefined,
    disallowedTools:
      base?.disallowedTools || override?.disallowedTools
        ? [...(base?.disallowedTools ?? []), ...(override?.disallowedTools ?? [])]
        : undefined,
  };
}

function applyOverrideToDefinition(
  definition: AgentProviderDefinition,
  override?: ProviderOverride,
): AgentProviderDefinition {
  if (!override) {
    return definition;
  }

  return {
    ...definition,
    label: override.label ?? definition.label,
    description: override.description ?? definition.description,
  };
}

function createDerivedDefinition(
  providerId: string,
  baseDefinition: AgentProviderDefinition,
  override: ProviderOverride,
): AgentProviderDefinition {
  if (!override.label) {
    throw new Error(`Custom provider '${providerId}' requires a label`);
  }

  return {
    ...baseDefinition,
    id: providerId,
    label: override.label,
    description: override.description ?? baseDefinition.description,
  };
}

function mapModel(
  provider: AgentProvider,
  model: AgentModelDefinition | ProviderProfileModel,
): AgentModelDefinition {
  return normalizeAgentModelDefinition({ ...model, provider });
}

function resolveConfiguredModels(
  provider: AgentProvider,
  client: AgentClient,
  models: ProviderProfileModel[],
): AgentModelDefinition[] {
  return models.map((model) => {
    const mapped = mapModel(provider, model);
    return client.resolveConfiguredModel?.(mapped) ?? mapped;
  });
}

function mergeModels(
  provider: AgentProvider,
  profileModels: ProviderProfileModel[],
  additionalModels: ProviderProfileModel[],
  runtimeModels: AgentModelDefinition[],
  options?: { profileModelsAreAdditive?: boolean; nativeModelsOnly?: boolean },
): AgentModelDefinition[] {
  const baseModels = runtimeModels.map((model) => mapModel(provider, model));
  const merged =
    profileModels.length > 0 && options?.profileModelsAreAdditive !== true
      ? mergeModelAdditions(
          provider,
          profileModels.map((model) => mapModel(provider, model)),
          additionalModels,
        )
      : mergeModelAdditions(provider, baseModels, [...profileModels, ...additionalModels]);
  if (!options?.nativeModelsOnly) return merged;
  // Managed accounts must keep the native catalog authoritative after custom
  // labels/defaults are applied. Configuration cannot invent or enable models.
  const nativeModels = new Map(baseModels.map((model) => [model.id, model]));
  return merged
    .filter((model) => nativeModels.has(model.id))
    .map((model) =>
      nativeModels.get(model.id)?.isSelectable === false
        ? Object.assign({}, model, { isSelectable: false })
        : model,
    );
}

function requiresNativeModelDiscovery(provider: AgentProvider, params: unknown): boolean {
  return (
    provider.startsWith("cli-account-") &&
    typeof params === "object" &&
    params !== null &&
    "ambleCliAccount" in params &&
    params.ambleCliAccount === true
  );
}

function mergeModelAdditions(
  provider: AgentProvider,
  baseModels: AgentModelDefinition[],
  modelAdditions: Array<ProviderProfileModel | AgentModelDefinition>,
): AgentModelDefinition[] {
  if (modelAdditions.length === 0) {
    return baseModels;
  }

  const mergedModels = [...baseModels];
  let hasAdditionalDefault = false;

  for (const model of modelAdditions) {
    const additionalModel = mapModel(provider, model);
    hasAdditionalDefault ||= additionalModel.isDefault === true;

    const existingIndex = mergedModels.findIndex((candidate) => candidate.id === model.id);
    if (existingIndex === -1) {
      mergedModels.push(additionalModel);
      continue;
    }

    const existingModel = mergedModels[existingIndex];
    const explicitlyEnablesCompatibilityModel =
      existingModel?.isSelectable === false && additionalModel.isSelectable === undefined;
    mergedModels[existingIndex] = {
      ...existingModel,
      ...additionalModel,
      ...(explicitlyEnablesCompatibilityModel ? { isSelectable: true } : {}),
    };
  }

  if (!hasAdditionalDefault) {
    return mergedModels;
  }

  const additionalDefaultIds = new Set(
    modelAdditions.filter((model) => model.isDefault === true).map((model) => model.id),
  );

  return mergedModels.map((model) =>
    additionalDefaultIds.has(model.id) ? model : Object.assign({}, model, { isDefault: false }),
  );
}

function bindClientDirectMethods(inner: AgentClient) {
  return {
    shutdown: inner.shutdown?.bind(inner),
    resolveCreateConfig: inner.resolveCreateConfig?.bind(inner),
    resolveConfiguredModel: inner.resolveConfiguredModel?.bind(inner),
    isCreateConfigUnattended: inner.isCreateConfigUnattended?.bind(inner),
    resolveUsageLaunch: inner.resolveUsageLaunch?.bind(inner),
    requireLaunchWrap: inner.requireLaunchWrap?.bind(inner),
    getCatalogCacheKey: inner.getCatalogCacheKey?.bind(inner),
    getCatalogBinaryFingerprint: inner.getCatalogBinaryFingerprint?.bind(inner),
    checkAvailability: inner.checkAvailability?.bind(inner),
    getDiagnostic: inner.getDiagnostic?.bind(inner),
  };
}

// Maps wrapped registry clients back to their unmerged provider discovery call so
// persistent catalog caches store only discovered entries and apply config overlays on load.
const rawCatalogFetchers = new WeakMap<AgentClient, AgentClient["fetchCatalog"]>();

function wrapClientProvider(
  provider: AgentProvider,
  inner: AgentClient,
  profileModels: ProviderProfileModel[],
  additionalModels: ProviderProfileModel[],
  profileModelsAreAdditive: boolean,
  directModelProvider: string | undefined,
  nativeModelsOnly: boolean,
  configuredOptions: ProviderOptions | undefined,
  supportsLaunchWrap: boolean,
): AgentClient {
  const listImportableSessions = inner.listImportableSessions?.bind(inner);
  const importSession = inner.importSession?.bind(inner);
  const listCommands = inner.listCommands?.bind(inner);
  const listControls = inner.listControls?.bind(inner);
  const checkDirectModel = (model: string | null | undefined) => {
    if (directModelProvider && (!model || !model.startsWith(`${directModelProvider}/`)))
      throw new Error(`Select a ${directModelProvider} model for this saved key.`);
  };
  const wrapDirectSession = (session: AgentSession): AgentSession => {
    const wrapped = wrapSessionProvider(provider, session);
    if (!directModelProvider || !wrapped.setModel) return wrapped;
    return {
      ...wrapped,
      get controls() {
        return wrapped.controls;
      },
      get openOptionsPatch() {
        return wrapped.openOptionsPatch;
      },
      setModel: (modelId) => {
        checkDirectModel(modelId);
        return wrapped.setModel!(modelId);
      },
    };
  };
  const configuredModelIds = [...profileModels, ...additionalModels].map((model) => model.id);
  // Converted where it is used, so a malformed configured default fails the call that reads it
  // rather than the registry that holds every provider.
  const configuredDefaults = () =>
    convertLegacyOptions({ provider: inner.provider, options: configuredOptions });
  const withDefaults = (own: ProviderOptions | undefined) =>
    mergeProviderOptions(configuredDefaults(), own);

  const wrapped: AgentClient = {
    ...bindClientDirectMethods(inner),
    provider,
    get capabilities() {
      return inner.capabilities;
    },
    nativeSessionStoreKey: inner.nativeSessionStoreKey?.bind(inner),
    catalogRefresh: inner.catalogRefresh,
    supportsLaunchWrap,
    archiveNativeSession: inner.archiveNativeSession
      ? (handle) => inner.archiveNativeSession!({ ...handle, provider: inner.provider })
      : undefined,
    unarchiveNativeSession: inner.unarchiveNativeSession
      ? (handle) => inner.unarchiveNativeSession!({ ...handle, provider: inner.provider })
      : undefined,
    createNativeAccountSetup: inner.createNativeAccountSetup?.bind(inner),
    createSession: async (config, launchContext, options) => {
      checkDirectModel(config.model);
      return wrapDirectSession(
        await inner.createSession(
          {
            ...config,
            provider: inner.provider,
            providerOptions: withDefaults(config.providerOptions),
          },
          launchContext,
          { ...options, configuredModelIds },
        ),
      );
    },
    resumeSession: async (handle, overrides, launchContext, options) => {
      if (directModelProvider && overrides?.model) checkDirectModel(overrides.model);
      const resumed = await inner.resumeSession(
        {
          ...handle,
          provider: inner.provider,
        },
        {
          ...overrides,
          provider: inner.provider,
          providerOptions: withDefaults(overrides?.providerOptions),
        },
        launchContext,
        { ...options, configuredModelIds },
      );
      if (directModelProvider) {
        try {
          checkDirectModel((await resumed.getRuntimeInfo()).model);
        } catch (error) {
          await resumed.close();
          throw error;
        }
      }
      return wrapDirectSession(resumed);
    },
    fetchCatalog: async (options, context) => {
      const catalog = await inner.fetchCatalog(
        { ...options, providerOptions: configuredDefaults() },
        context,
      );
      return {
        ...catalog,
        models: mergeModels(
          provider,
          profileModels,
          additionalModels,
          directModelProvider
            ? catalog.models.filter((model) => model.id.startsWith(`${directModelProvider}/`))
            : catalog.models,
          {
            profileModelsAreAdditive,
            nativeModelsOnly,
          },
        ).filter((model) => !directModelProvider || model.id.startsWith(`${directModelProvider}/`)),
        modes: catalog.modes,
      };
    },
    ...(inner.fixedModes ? { fixedModes: inner.fixedModes } : {}),
    resolveDefaultModeId: inner.resolveDefaultModeId
      ? async ({ config, env, signal }: ResolveAgentDefaultModeInput) =>
          await inner.resolveDefaultModeId?.({
            config: {
              ...config,
              provider: inner.provider,
              providerOptions: withDefaults(config.providerOptions),
            },
            env,
            signal,
          })
      : undefined,
    effectiveOptions: (own) => withDefaults(own) ?? {},
    resolveCapabilities: inner.resolveCapabilities
      ? (own) => inner.resolveCapabilities!(withDefaults(own))
      : undefined,
    listCommands: listCommands
      ? async (config) =>
          await listCommands({
            ...config,
            provider: inner.provider,
            providerOptions: withDefaults(config.providerOptions),
          })
      : undefined,
    listControls: listControls
      ? async (config) =>
          await listControls({
            ...config,
            provider: inner.provider,
            providerOptions: withDefaults(config.providerOptions),
          })
      : undefined,
    listImportableSessions:
      !directModelProvider && listImportableSessions
        ? async (options) =>
            await listImportableSessions({ ...options, providerOptions: configuredDefaults() })
        : undefined,
    importSession:
      !directModelProvider && importSession
        ? async (input, context) => {
            const imported = await importSession(input, {
              ...context,
              config: {
                ...context.config,
                provider: inner.provider,
                providerOptions: withDefaults(context.config.providerOptions),
              },
              storedConfig: {
                ...context.storedConfig,
                provider: inner.provider,
              },
            });
            const persistence = mapPersistenceHandle(provider, imported.persistence);
            if (!persistence) {
              throw new Error(`Provider '${provider}' import did not return persistence`);
            }
            return {
              ...imported,
              session: wrapSessionProvider(provider, imported.session),
              config: {
                ...imported.config,
                provider,
                providerOptions: context.storedConfig.providerOptions,
              },
              persistence,
            };
          }
        : undefined,
    isAvailable: (signal, options) => inner.isAvailable(signal, options),
    checkInstallation: inner.checkInstallation?.bind(inner),
    isInstalled: inner.isInstalled?.bind(inner),
    installation: inner.installation,
  };
  rawCatalogFetchers.set(wrapped, (options, context) =>
    inner.fetchCatalog({ ...options, providerOptions: configuredDefaults() }, context),
  );
  return wrapped;
}

function createRegistryEntry(
  logger: Logger,
  provider: AgentProvider,
  resolved: ResolvedProvider,
): ProviderDefinition {
  const modelClient = resolved.createBaseClient(logger, resolved.runtimeSettings);
  const profileModels = resolveConfiguredModels(provider, modelClient, resolved.profileModels);
  const directParams = resolved.providerParams as Record<string, unknown> | undefined;
  const nativeModelsOnly = requiresNativeModelDiscovery(provider, directParams);
  const directModelProvider =
    typeof directParams?.ambleDirectModelProvider === "string"
      ? directParams.ambleDirectModelProvider
      : undefined;
  const additionalModels = resolveConfiguredModels(
    provider,
    modelClient,
    resolved.additionalModels,
  );
  const hasReplacementModels =
    profileModels.length > 0 && !resolved.profileModelsAreAdditive && !nativeModelsOnly;
  const replacementModels = hasReplacementModels
    ? profileModels.map((model) => mapModel(provider, model))
    : [];

  const decorateModes = (modes: AgentMode[]): AgentMode[] =>
    modes.map((mode) => {
      if (
        mode.icon &&
        mode.colorTier &&
        mode.permissionTier !== undefined &&
        mode.isUnattended !== undefined
      ) {
        return mode;
      }
      const definitionMode = resolved.definition.modes.find((d) => d.id === mode.id);
      if (!definitionMode) return mode;
      return Object.assign({}, mode, {
        icon: mode.icon ?? definitionMode.icon,
        colorTier: mode.colorTier ?? definitionMode.colorTier,
        ...(mode.permissionTier !== undefined || definitionMode.permissionTier !== undefined
          ? { permissionTier: mode.permissionTier ?? definitionMode.permissionTier }
          : {}),
        ...(mode.isUnattended !== undefined || definitionMode.isUnattended !== undefined
          ? { isUnattended: mode.isUnattended ?? definitionMode.isUnattended }
          : {}),
      });
    });

  // Saved local profiles must reach the provider client for a bounded metadata
  // probe. Their replacement model list is persisted, but availability is not.
  const isSavedLocalModel =
    parseSavedLocalModel(
      typeof resolved.providerParams === "object" && resolved.providerParams !== null
        ? (resolved.providerParams as Record<string, unknown>)
        : undefined,
      resolved.runtimeSettings?.env,
    ) !== null;
  const hasStaticModes = resolved.definition.modes.length > 0 && !isSavedLocalModel;

  const applyCatalogConfig = (catalog: ProviderCatalog): ProviderCatalog => {
    if (hasReplacementModels) {
      return {
        ...catalog,
        models: mergeModelAdditions(provider, replacementModels, additionalModels),
        modes: decorateModes(hasStaticModes ? resolved.definition.modes : catalog.modes),
      };
    }
    // Amble: a saved key offers only its own service's models, and native accounts only native ones.
    const ownModel = (model: { id: string }) =>
      !directModelProvider || model.id.startsWith(`${directModelProvider}/`);
    return {
      ...catalog,
      models: mergeModels(
        provider,
        profileModels,
        additionalModels,
        catalog.models.filter(ownModel),
        { profileModelsAreAdditive: resolved.profileModelsAreAdditive, nativeModelsOnly },
      ).filter(ownModel),
      modes: decorateModes(catalog.modes),
    };
  };

  const fetchRawCatalog = async (
    options: FetchCatalogOptions,
    client?: AgentClient,
    context?: ProviderRefreshContext,
  ): Promise<{ catalog: ProviderCatalog; discovered: boolean }> => {
    const catalogClient = client ?? modelClient;
    if (hasReplacementModels && hasStaticModes) {
      const defaultModeId = await runProviderRefreshActivity(
        context,
        "default-mode",
        async () =>
          await catalogClient.resolveDefaultModeId?.({
            config: {
              provider,
              cwd: options.scope === "workspace" ? options.cwd : process.cwd(),
            },
            signal: context?.signal,
          }),
      );
      return {
        discovered: false,
        catalog: {
          models: [],
          modes: resolved.definition.modes,
          defaultModeId,
        },
      };
    }
    const rawFetch = rawCatalogFetchers.get(catalogClient);
    const catalog = rawFetch
      ? await rawFetch(options, context)
      : await catalogClient.fetchCatalog(options, context);
    return { discovered: true, catalog };
  };

  const {
    createBaseClient: _createBaseClient,
    contract: _contract,
    instancePort,
    retireBaseClient: _retireBaseClient,
    ...configuration
  } = resolved;
  return {
    ...resolved.definition,
    ...(instancePort ? { instancePort } : {}),
    launchRuntimeSettings: async () =>
      launchSettings(resolved, await instancePort?.resolveRuntime()),
    nativeSessionStoreKey: modelClient.nativeSessionStoreKey?.bind(modelClient),
    catalogRefresh:
      resolved.definition.catalogRefresh ?? modelClient.catalogRefresh ?? "background",
    configuration,
    // A transferred credential cannot execute until native authentication AND
    // a fresh native catalog are proved, including after crash/failed rollback.
    enabled:
      resolved.enabled &&
      (directParams?.ambleAccountTransferId === undefined ||
        (directParams.ambleCliAccountVerified === true &&
          resolved.runtimeSettings?.env?.LYRE_NATIVE_ACCOUNT_VERIFIED === "1")),
    derivedFromProviderId: resolved.derivedFromProviderId,
    optionsSchema: resolved.contract.optionsSchema,
    supportsLaunchWrap: resolved.contract.supportsLaunchWrap === true,
    validateOptions: (options) =>
      validateProviderOptions(provider, resolved.contract.optionsSchema, options),
    applyOptions: (config, options) => ({ ...config, providerOptions: options }),
    createClient: (providerLogger: Logger) =>
      createResolvedProviderClient(providerLogger, provider, resolved),
    resolveCreateConfig: modelClient.resolveCreateConfig ?? resolveDefaultAgentCreateConfig,
    isCreateConfigUnattended:
      modelClient.isCreateConfigUnattended ?? isDefaultAgentCreateConfigUnattended,
    applyCatalogConfig,
    fetchRawCatalog,
    fetchCatalog: async (
      options: FetchCatalogOptions,
      client?: AgentClient,
      context?: ProviderRefreshContext,
    ) => {
      const catalogClient = client ?? modelClient;
      if (hasReplacementModels) {
        // Replacement models skip runtime model discovery, but additionalModels
        // must still be merged on top. If modes are dynamic, probe for modes via
        // the single catalog API; otherwise use static/empty modes with no runtime.
        const models = mergeModelAdditions(provider, replacementModels, additionalModels);
        if (hasStaticModes) {
          const defaultModeId = await runProviderRefreshActivity(
            context,
            "default-mode",
            async () =>
              await catalogClient.resolveDefaultModeId?.({
                config: {
                  provider,
                  cwd: options.scope === "workspace" ? options.cwd : process.cwd(),
                },
                signal: context?.signal,
              }),
          );
          return {
            models,
            modes: decorateModes(resolved.definition.modes),
            defaultModeId,
          };
        }
        const catalog = await catalogClient.fetchCatalog(options, context);
        return { ...catalog, models, modes: decorateModes(catalog.modes) };
      }

      const catalog = await catalogClient.fetchCatalog(options, context);
      return {
        ...catalog,
        models: mergeModels(
          provider,
          profileModels,
          additionalModels,
          directModelProvider
            ? catalog.models.filter((model) => model.id.startsWith(`${directModelProvider}/`))
            : catalog.models,
          {
            profileModelsAreAdditive: resolved.profileModelsAreAdditive,
            nativeModelsOnly,
          },
        ).filter((model) => !directModelProvider || model.id.startsWith(`${directModelProvider}/`)),
        modes: decorateModes(catalog.modes),
      };
    },
  };
}

function createResolvedProviderClient(
  logger: Logger,
  provider: AgentProvider,
  resolved: ResolvedProvider,
): AgentClient {
  const inner = resolved.instancePort
    ? createInstanceRuntimeClient({
        port: resolved.instancePort,
        createClient: (runtime) =>
          resolved.createBaseClient(logger, launchSettings(resolved, runtime)),
        retire: resolved.retireBaseClient,
      })
    : resolved.createBaseClient(logger, resolved.runtimeSettings);
  // Account setup launches with the settings at hand, without the instance's own directory or
  // secrets: offered on a configured instance it would sign in the default account instead.
  if (resolved.instance?.instanceDir || resolved.instance?.instanceSettings) {
    inner.createNativeAccountSetup = undefined;
  }
  const profileModels = resolveConfiguredModels(provider, inner, resolved.profileModels);
  const additionalModels = resolveConfiguredModels(provider, inner, resolved.additionalModels);
  const hasModelOverrides = profileModels.length > 0 || additionalModels.length > 0;
  const directParams = resolved.providerParams as Record<string, unknown> | undefined;
  const directModelProvider =
    typeof directParams?.ambleDirectModelProvider === "string"
      ? directParams.ambleDirectModelProvider
      : undefined;
  if (
    inner.provider === provider &&
    !hasModelOverrides &&
    !directModelProvider &&
    !resolved.providerOptions &&
    // A wrap-capable client is always wrapped so it reports `supportsLaunchWrap`.
    resolved.contract.supportsLaunchWrap !== true
  ) {
    inner.supportsLaunchWrap ??= false;
    return inner;
  }
  return wrapClientProvider(
    provider,
    inner,
    profileModels,
    additionalModels,
    resolved.profileModelsAreAdditive,
    directModelProvider,
    requiresNativeModelDiscovery(provider, directParams),
    resolved.providerOptions,
    resolved.contract.supportsLaunchWrap === true,
  );
}

function adapterProviderParams(params: unknown): unknown {
  if (!params || typeof params !== "object" || Array.isArray(params)) return params;
  const values = params as Record<string, unknown>;
  const {
    ambleCliAccount: _accountMarker,
    ambleCliAccountVerified: _accountProof,
    ambleCliAccountLoginVerified: _loginProof,
    ambleAccountTransferId: _transferIdentity,
    ambleDirectKey: _keyMarker,
    ambleDirectKeyProvider: _keySource,
    ambleDirectModelProvider: _modelSource,
    ...adapterParams
  } = values;
  return adapterParams;
}

/** What a launch uses: the configured settings, plus the instance's contribution once resolved. */
function launchSettings(
  resolved: ResolvedProvider,
  runtime: ProviderInstanceRuntime | undefined,
): ProviderRuntimeSettings | undefined {
  return runtime
    ? applyInstanceRuntime(resolved.runtimeSettings, runtime)
    : resolved.runtimeSettings;
}

type InstancePortFactory = NonNullable<RegisteredProviderDefinition["createInstancePort"]>;

/** How a provider builds instance ports: built-in hooks, or the hooks its plugin registered. */
function instancePortFactory(
  providerId: string,
  options: Pick<BuildProviderRegistryOptions, "builtinInstanceHooks" | "pluginProviders">,
): InstancePortFactory | undefined {
  const hooks = options.builtinInstanceHooks?.[providerId];
  if (hooks) return (input) => createInProcessInstancePort({ ...input, hooks });
  return options.pluginProviders?.[providerId]?.createInstancePort;
}

/**
 * The port for one configured instance. A provider that declares instance hooks always has one;
 * any other gets one only when the user configured an instance, so its files and secrets can be
 * cleaned up when the instance is deleted.
 */
function resolveInstance(input: {
  id: string;
  baseProvider: string;
  createPort: InstancePortFactory | undefined;
  override: ProviderOverride | undefined;
  storage: ProviderInstanceStorage | undefined;
  /** The base is not registered, so it may hold secrets for this instance. */
  baseMissing?: boolean;
}): { instance: ProviderInstanceOverride; instancePort: ProviderInstancePort } | undefined {
  const { id, baseProvider, createPort, override, storage } = input;
  const configured = override?.instanceDir === true || override?.instanceSettings !== undefined;
  if (!storage || (!createPort && !configured && !input.baseMissing)) return undefined;
  const instance: ProviderInstanceOverride = {
    ...(override?.instanceDir ? { instanceDir: true } : {}),
    ...(override?.instanceSettings ? { instanceSettings: override.instanceSettings } : {}),
    ...(override?.env ? { env: override.env } : {}),
  };
  const portInput = { id, baseProvider, override: instance, storage };
  return {
    instance,
    instancePort: createPort ? createPort(portInput) : createInProcessInstancePort(portInput),
  };
}

function buildResolvedBuiltinProviders(
  providerOverrides: Record<string, ProviderOverride>,
  runtimeSettings: AgentProviderRuntimeSettingsMap | undefined,
  options: Pick<
    BuildProviderRegistryOptions,
    | "workspaceGitService"
    | "managedProcesses"
    | "ompRuntime"
    | "openCodeBridge"
    | "storeInProcessRuntime"
    | "movedProviders"
    | "resolveCodexContinuation"
    | "resolveClaudeContinuation"
    | "resolvePiContinuation"
    | "resolveOmpContinuation"
    | "resolveCopilotContinuation"
    | "resolveOpenCodeContinuation"
    | "linkOpenCodeSnapshot"
    | "builtinInstanceHooks"
    | "pluginProviders"
    | "instanceStorage"
  >,
  isDev: boolean,
): Map<string, ResolvedProvider> {
  const resolvedProviders = new Map<string, ResolvedProvider>();

  const definitions = isDev
    ? [...AGENT_PROVIDER_DEFINITIONS, ...DEV_AGENT_PROVIDER_DEFINITIONS]
    : AGENT_PROVIDER_DEFINITIONS;

  const moved = new Set((options.movedProviders ?? []).map((entry) => entry.providerId));
  for (const definition of definitions) {
    // A moved provider has no host implementation; its plugin, or the install state, supplies it.
    // A caller that does not know about the move (no host context) must not fail the registry
    // for a definition the protocol still lists but the host no longer implements.
    if (moved.has(definition.id) || !PROVIDER_CLIENT_FACTORIES[definition.id]) continue;
    const override = providerOverrides[definition.id];
    const factory = getProviderClientFactory(definition.id);
    const mergedRuntimeSettings = mergeRuntimeSettings(
      runtimeSettings?.[definition.id],
      toRuntimeSettings(override),
    );

    resolvedProviders.set(definition.id, {
      definition: applyOverrideToDefinition(definition, override),
      runtimeSettings: mergedRuntimeSettings,
      profileModels: override?.models ?? [],
      additionalModels: override?.additionalModels ?? [],
      profileModelsAreAdditive: false,
      enabled: override?.enabled ?? definition.enabledByDefault ?? true,
      derivedFromProviderId: null,
      providerParams: override?.params,
      providerOptions: configuredProviderOptions(override),
      ...resolveInstance({
        id: definition.id,
        baseProvider: definition.id,
        createPort: instancePortFactory(definition.id, options),
        override,
        storage: options.instanceStorage,
      }),
      createBaseClient: (logger, settings) =>
        factory(logger, settings, {
          workspaceGitService: options.workspaceGitService,
          managedProcesses: options.managedProcesses,
          ompRuntime: options.ompRuntime,
          openCodeBridge: options.openCodeBridge,
          storeInProcessRuntime: options.storeInProcessRuntime,
          providerParams: override?.params,
          resolveCodexContinuation: options.resolveCodexContinuation,
          resolveClaudeContinuation: options.resolveClaudeContinuation,
          resolvePiContinuation: options.resolvePiContinuation,
          resolveOmpContinuation: options.resolveOmpContinuation,
          resolveCopilotContinuation: options.resolveCopilotContinuation,
          resolveOpenCodeContinuation: options.resolveOpenCodeContinuation,
          linkOpenCodeSnapshot: options.linkOpenCodeSnapshot,
          localModel:
            definition.id === "opencode"
              ? parseSavedLocalModel(override?.params, mergedRuntimeSettings?.env)
              : undefined,
        }),
      contract: PROVIDER_CONTRACTS[definition.id] ?? UNSUPPORTED_PROVIDER_CONTRACT,
    });
  }

  return resolvedProviders;
}

function addDerivedProviders(
  resolvedProviders: Map<string, ResolvedProvider>,
  providerOverrides: Record<string, ProviderOverride>,
  options: Pick<
    BuildProviderRegistryOptions,
    | "managedProcesses"
    | "ompRuntime"
    | "openCodeBridge"
    | "storeInProcessRuntime"
    | "remoteModels"
    | "remoteTerminalHost"
    | "remoteContextStore"
    | "remoteContextAuthority"
    | "resolveCodexContinuation"
    | "resolveClaudeContinuation"
    | "resolvePiContinuation"
    | "resolveOmpContinuation"
    | "resolveCopilotContinuation"
    | "resolveOpenCodeContinuation"
    | "linkOpenCodeSnapshot"
    | "builtinInstanceHooks"
    | "pluginProviders"
    | "instanceStorage"
  >,
): void {
  for (const [providerId, override] of Object.entries(providerOverrides)) {
    if (resolvedProviders.has(providerId) || BUILTIN_PROVIDER_IDS.includes(providerId)) {
      continue;
    }

    if (!override.extends) {
      continue;
    }

    if (override.extends === "remote") {
      resolvedProviders.set(
        providerId,
        resolveRemoteProvider(
          providerId,
          override,
          {
            broker: options.remoteModels,
            terminalHost: options.remoteTerminalHost,
            contextStore: options.remoteContextStore,
            contextAuthority: options.remoteContextAuthority,
            managedProcesses: options.managedProcesses,
            openCodeBridge: options.openCodeBridge,
          },
          {
            createDerivedDefinition,
            contracts: {
              opencode: PROVIDER_CONTRACTS.opencode!,
              unsupported: UNSUPPORTED_PROVIDER_CONTRACT,
            },
            opencodeRuntimeSettings: resolvedProviders.get("opencode")?.runtimeSettings,
          },
        ),
      );
      continue;
    }

    if (override.extends === "acp") {
      if (!override.command || !isNonEmptyStringArray(override.command)) {
        throw new Error(`ACP provider '${providerId}' requires a command`);
      }
      // Capture command in const for closure - TypeScript can't track type refinement inside closures
      const command = override.command;

      resolvedProviders.set(providerId, {
        definition: createDerivedDefinition(
          providerId,
          {
            id: providerId,
            label: override.label ?? providerId,
            description: override.description ?? "Custom ACP provider",
            defaultModeId: null,
            modes: [],
          },
          override,
        ),
        runtimeSettings: toRuntimeSettings(override),
        profileModels: override.models ?? [],
        additionalModels: override.additionalModels ?? [],
        profileModelsAreAdditive: false,
        enabled: override.enabled !== false,
        derivedFromProviderId: null,
        providerParams: override.params,
        providerOptions: configuredProviderOptions(override),
        createBaseClient: (logger) => {
          const acpOptions = {
            logger,
            command,
            env: override.env,
            providerId,
            label: override.label ?? providerId,
            providerParams: override.params,
            providerOptions: configuredProviderOptions(override),
          };
          if (providerId === "cursor") {
            return new CursorACPAgentClient(acpOptions);
          }
          if (providerId === "kimi") {
            return new KimiACPAgentClient(acpOptions);
          }
          if (providerId === "kiro") {
            return new KiroACPAgentClient(acpOptions);
          }
          if (providerId === "traecli") {
            return new TraeACPAgentClient(acpOptions);
          }
          if (isGeminiCommand(command)) {
            return new GeminiACPAgentClient({
              ...acpOptions,
              knownHomes: () =>
                Object.values(providerOverrides)
                  .filter(
                    (profile) => profile.extends === "acp" && isGeminiCommand(profile.command),
                  )
                  .map((profile) => geminiHome({ ...process.env, ...profile.env })),
            });
          }
          const commandIsNative =
            /^(agy|agy\.exe)$/i.test(path.win32.basename(command[0])) &&
            command.slice(1).includes("acp");
          const grokCommandIsNative = isGrokAcpCommand(command);
          return new GenericACPAgentClient({
            ...acpOptions,
            ...(commandIsNative
              ? { prepareInstructions: prepareAgyInstructions({ commandIsNative }) }
              : grokCommandIsNative
                ? { prepareInstructions: prepareGrokInstructions({ commandIsNative: true }) }
                : {}),
          });
        },
        contract: CUSTOM_ACP_PROVIDER_CONTRACT,
      });
      continue;
    }

    const baseProviderId = override.extends;
    const baseProvider = resolvedProviders.get(baseProviderId);
    if (!baseProvider) {
      // A named copy's base can be a plugin that is not loaded yet, or is offline.
      if (!override.label) {
        throw new Error(
          `Custom provider '${providerId}' extends unknown provider '${baseProviderId}'`,
        );
      }
      resolvedProviders.set(
        providerId,
        createMissingBasePlaceholder({
          providerId,
          baseProviderId,
          override,
          storage: options.instanceStorage,
        }),
      );
      continue;
    }

    const mergedRuntimeSettings = mergeRuntimeSettings(
      baseProvider.runtimeSettings,
      toRuntimeSettings(override),
    );
    const baseDefinition = baseProvider.definition;
    const pluginBase = options.pluginProviders?.[baseProviderId];
    const baseFactory = pluginBase ? undefined : getProviderClientFactory(baseProviderId);
    const providerParams = override.params ?? baseProvider.providerParams;

    resolvedProviders.set(providerId, {
      definition: createDerivedDefinition(providerId, baseDefinition, override),
      runtimeSettings: mergedRuntimeSettings,
      profileModels: override.models ?? [],
      additionalModels: override.additionalModels ?? [],
      profileModelsAreAdditive: false,
      enabled: override.enabled !== false,
      derivedFromProviderId: baseProviderId,
      providerParams,
      providerOptions: configuredProviderOptions(override) ?? baseProvider.providerOptions,
      ...resolveInstance({
        id: providerId,
        baseProvider: baseProviderId,
        createPort: instancePortFactory(baseProviderId, options),
        override,
        storage: options.instanceStorage,
      }),
      retireBaseClient: pluginBase?.retireClient,
      createBaseClient: (logger, settings) => {
        if (!baseFactory) return pluginBase!.createClient(logger, settings);
        return baseFactory(logger, settings, {
          managedProcesses: options.managedProcesses,
          ompRuntime: options.ompRuntime,
          openCodeBridge: options.openCodeBridge,
          storeInProcessRuntime: options.storeInProcessRuntime,
          providerParams,
          localModel:
            baseProviderId === "opencode"
              ? parseSavedLocalModel(override.params, mergedRuntimeSettings?.env)
              : undefined,
          customProvider: {
            id: providerId,
            label: override.label ?? providerId,
            extends: baseProviderId,
          },
          resolveCodexContinuation: options.resolveCodexContinuation,
          resolveClaudeContinuation: options.resolveClaudeContinuation,
          resolvePiContinuation: options.resolvePiContinuation,
          resolveOmpContinuation: options.resolveOmpContinuation,
          resolveCopilotContinuation: options.resolveCopilotContinuation,
          resolveOpenCodeContinuation: options.resolveOpenCodeContinuation,
          linkOpenCodeSnapshot: options.linkOpenCodeSnapshot,
        });
      },
      contract: baseProvider.contract,
    });
  }
}

function hasRequiredPluginConfiguration(
  definition: RegisteredProviderDefinition,
  override: ProviderOverride | undefined,
): boolean {
  return !definition.requiresConfiguration || Boolean(override);
}

function applyStoreProviderPolicy(
  resolvedProviders: Map<string, ResolvedProvider>,
  options: BuildProviderRegistryOptions,
): void {
  if (resolveHostDistribution().edition !== "mac-app-store-host") return;
  // Only factories whose execution stays in the existing local tool loop qualify
  // for this source prototype. A signed bundled CLI needs separate native proof.
  for (const [id, provider] of resolvedProviders) {
    // Only resolveRemoteProvider's managed branch makes both positive claims.
    // Its OpenCode branch constructs a runtime even though remoteModel is true.
    const inProcessRemote = provider.remoteModel && provider.supportsHarnessExperiments;
    if (inProcessRemote) continue;
    const endpoint = resolveStoreInferenceEndpoint({
      provider: id,
      baseProvider: provider.derivedFromProviderId,
      params: provider.providerParams as Record<string, unknown> | undefined,
      env: provider.runtimeSettings?.env,
    });
    if (!endpoint) {
      resolvedProviders.delete(id);
      continue;
    }
    provider.contract = UNSUPPORTED_PROVIDER_CONTRACT;
    provider.providerOptions = undefined;
    provider.definition = { ...provider.definition, modes: [], defaultModeId: "build" };
    provider.instancePort = undefined;
    provider.createBaseClient = () =>
      new StoreInProcessAgentClient({
        provider: id,
        label: provider.definition.label,
        endpoint,
        models: endpoint.local
          ? undefined
          : [...provider.profileModels, ...provider.additionalModels]
              .filter((model) => model.id.startsWith(`${endpoint.modelPrefix}/`))
              .map((model) => mapModel(id, model)),
        runtime: options.storeInProcessRuntime,
        terminalHost: options.remoteTerminalHost,
        contextStore: options.remoteContextStore,
        contextAuthority: options.remoteContextAuthority,
      });
  }
}

export function buildProviderRegistry(
  logger: Logger,
  options: BuildProviderRegistryOptions = {},
): Record<AgentProvider, ProviderDefinition> {
  const providerOverrides = options.providerOverrides ?? {};
  const continuations = nativeContinuationOptions(options);
  const composition = { ...options, ...continuations.options };
  const resolvedProviders = buildResolvedBuiltinProviders(
    providerOverrides,
    options.runtimeSettings,
    composition,
    options.isDev === true,
  );
  const pluginProviders = Object.entries(options?.pluginProviders ?? {});
  for (const [provider, definition] of pluginProviders.filter(([, entry]) => !entry.derive)) {
    if (resolvedProviders.has(provider)) {
      throw new Error(`Plugin provider '${provider}' conflicts with a built-in provider`);
    }
    const override = providerOverrides[provider];
    if (!hasRequiredPluginConfiguration(definition, override)) continue;

    if (override?.extends) {
      logger.warn({ provider }, "Plugin provider shadowed by configured provider");
      continue;
    }
    resolvedProviders.set(provider, {
      definition: applyOverrideToDefinition(definition, override),
      runtimeSettings: mergeRuntimeSettings(
        options?.runtimeSettings?.[provider],
        toRuntimeSettings(override),
      ),
      profileModels: override?.models ?? [],
      additionalModels: override?.additionalModels ?? [],
      profileModelsAreAdditive: false,
      enabled: override?.enabled ?? definition.enabledByDefault ?? true,
      derivedFromProviderId: null,
      providerParams: override?.params,
      providerOptions: configuredProviderOptions(override),
      ...resolveInstance({
        id: provider,
        baseProvider: provider,
        createPort: instancePortFactory(provider, options),
        override,
        storage: options.instanceStorage,
      }),
      createBaseClient: (clientLogger, settings) => definition.createClient(clientLogger, settings),
      retireBaseClient: definition.retireClient,
      contract: {
        optionsSchema: z.record(z.string(), z.json()),
        supportsLaunchWrap: definition.supportsLaunchWrap,
      },
    });
  }
  addDerivedPluginProviders({
    logger,
    entries: pluginProviders.filter(([, entry]) => entry.derive),
    providerOverrides,
    resolvedProviders,
    options,
    composition,
  });
  addMovedProviderPlaceholders(resolvedProviders, options.movedProviders);
  addDerivedProviders(resolvedProviders, providerOverrides, composition);
  applyStoreProviderPolicy(resolvedProviders, options);
  continuations.update(resolvedProviders);
  return Object.fromEntries(
    [...resolvedProviders.entries()].map(([provider, resolved]) => [
      provider,
      createRegistryEntry(logger, provider, resolved),
    ]),
  ) as Record<AgentProvider, ProviderDefinition>;
}

export function getProviderIds(
  registry: Record<AgentProvider, ProviderDefinition>,
): AgentProvider[] {
  return Object.keys(registry);
}

// Deprecated: Use buildProviderRegistry instead
export const PROVIDER_REGISTRY: Record<AgentProvider, ProviderDefinition> =
  null as unknown as Record<AgentProvider, ProviderDefinition>;

export function createAllClients(
  logger: Logger,
  options?: BuildProviderRegistryOptions,
): Record<AgentProvider, AgentClient> {
  return createClientsFromRegistry(buildProviderRegistry(logger, options), logger);
}

export function createClientsFromRegistry(
  registry: Record<AgentProvider, ProviderDefinition>,
  logger: Logger,
): Record<AgentProvider, AgentClient> {
  return Object.fromEntries(
    Object.entries(registry).map(([provider, definition]) => [
      provider,
      definition.createClient(logger),
    ]),
  ) as Record<AgentProvider, AgentClient>;
}

export async function shutdownProviders(
  logger: Logger,
  options?: BuildProviderRegistryOptions,
): Promise<void> {
  const clients = createAllClients(logger, options);
  await shutdownAgentClients(Object.values(clients), logger);
}

export async function shutdownAgentClients(
  clients: Iterable<AgentClient>,
  logger: Logger,
): Promise<void> {
  await Promise.all(
    Array.from(clients).map(async (client) => {
      if (!client.shutdown) return;
      try {
        await client.shutdown();
      } catch (error) {
        logger.warn({ err: error, provider: client.provider }, "Provider client shutdown failed");
      }
    }),
  );
}

function configuredProviderOptions(
  override: ProviderOverride | undefined,
): ProviderOptions | undefined {
  // COMPAT(providerParams): added in v0.10.0, remove after 2027-03-30.
  if (override?.options) return override.options;
  const params = override?.params;
  // Amble account and local-model metadata retain their host-owned configuration channel.
  if (
    params &&
    typeof params === "object" &&
    Object.keys(params).some((key) => key.startsWith("lyre") || key === "localModel")
  )
    return undefined;
  return adapterProviderParams(params) as ProviderOptions | undefined;
}

interface DerivedPluginProviderInput {
  logger: Logger;
  provider: string;
  definition: RegisteredProviderDefinition;
  derive: HostProviderDerivation;
  override?: ProviderOverride;
  resolvedProviders: Map<string, ResolvedProvider>;
  options: BuildProviderRegistryOptions;
  composition: BuildProviderRegistryOptions;
}

/**
 * The runtime settings a derived provider's adapter runs with. The adapter's environment is exactly
 * what the plugin derived: the saved provider environment is the plugin's own configuration (model
 * selection, gateway mode, a key it is replacing), so forwarding it would hand the adapter
 * process settings that are not the adapter's. The command and tool restrictions still apply.
 */
export function derivedAdapterSettings(
  settings: ProviderRuntimeSettings | undefined,
  env: Record<string, string>,
): ProviderRuntimeSettings | undefined {
  return mergeRuntimeSettings(settings ? { ...settings, env: undefined } : undefined, { env });
}

/**
 * A plugin provider that runs on a built-in adapter. It takes the adapter's modes and option
 * contract; the plugin supplies the environment and model catalogue through `derive`.
 */
function createDerivedPluginProvider(input: DerivedPluginProviderInput): ResolvedProvider | null {
  const { provider, definition, derive, override, resolvedProviders, composition } = input;
  const base = resolvedProviders.get(derive.from);
  if (!base) return null;
  const baseFactory = getProviderClientFactory(derive.from);
  const settings = mergeRuntimeSettings(
    composition.runtimeSettings?.[provider],
    toRuntimeSettings(override),
  );
  const providerParams = override?.params ?? base.providerParams;
  return {
    definition: applyOverrideToDefinition(
      { ...definition, defaultModeId: base.definition.defaultModeId, modes: base.definition.modes },
      override,
    ),
    runtimeSettings: settings,
    profileModels: override?.models ?? [],
    additionalModels: override?.additionalModels ?? [],
    profileModelsAreAdditive: false,
    enabled: override?.enabled ?? definition.enabledByDefault ?? true,
    derivedFromProviderId: derive.from,
    providerParams,
    providerOptions: configuredProviderOptions(override) ?? base.providerOptions,
    createBaseClient: (logger) =>
      new DerivedAgentClient({
        provider,
        label: definition.label,
        derive,
        modes: base.definition.modes,
        defaultModeId: base.definition.defaultModeId,
        logger,
        createInner: (env) =>
          baseFactory(logger, derivedAdapterSettings(settings, env), {
            managedProcesses: composition.managedProcesses,
            providerParams,
            customProvider: { id: provider, label: definition.label, extends: derive.from },
            resolveCodexContinuation: composition.resolveCodexContinuation,
            resolveClaudeContinuation: composition.resolveClaudeContinuation,
            resolvePiContinuation: composition.resolvePiContinuation,
            resolveOmpContinuation: composition.resolveOmpContinuation,
            resolveCopilotContinuation: composition.resolveCopilotContinuation,
            resolveOpenCodeContinuation: composition.resolveOpenCodeContinuation,
            linkOpenCodeSnapshot: composition.linkOpenCodeSnapshot,
          }),
      }),
    contract: base.contract,
  };
}

const MOVED_PROVIDER_CAPABILITIES = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: false,
} as const;

/**
 * The entry a moved provider keeps while its owner plugin is absent: visible to settings so the
 * person sees what to install, never offered by a model picker, and unable to start a session.
 */
/**
 * A provider whose base is not registered stays listed with the reason, and keeps a port so
 * deleting it still removes its saved files and secrets.
 */
function createMissingBasePlaceholder(input: {
  providerId: string;
  baseProviderId: string;
  override: ProviderOverride;
  storage: ProviderInstanceStorage | undefined;
}): ResolvedProvider {
  const { providerId, baseProviderId, override, storage } = input;
  const message = `Custom provider '${providerId}' extends unknown provider '${baseProviderId}'`;
  const unavailable = async (): Promise<never> => {
    throw new Error(message);
  };
  return {
    definition: {
      id: providerId,
      label: override.label ?? providerId,
      description: override.description ?? message,
      defaultModeId: null,
      modes: [],
    },
    runtimeSettings: toRuntimeSettings(override),
    profileModels: override.models ?? [],
    additionalModels: override.additionalModels ?? [],
    profileModelsAreAdditive: false,
    enabled: override.enabled !== false,
    derivedFromProviderId: null,
    providerOptions: configuredProviderOptions(override),
    ...resolveInstance({
      id: providerId,
      baseProvider: baseProviderId,
      createPort: undefined,
      override,
      storage,
      baseMissing: true,
    }),
    createBaseClient: () => ({
      provider: providerId,
      capabilities: { ...MOVED_PROVIDER_CAPABILITIES },
      createSession: unavailable,
      resumeSession: unavailable,
      fetchCatalog: unavailable,
      isAvailable: async () => false,
      checkAvailability: async () => ({ status: "error", message }),
      getDiagnostic: async () => ({ diagnostic: message }),
    }),
    contract: UNSUPPORTED_PROVIDER_CONTRACT,
  };
}

function createMovedProviderPlaceholder(moved: MovedProviderPlaceholder): ResolvedProvider {
  const message = `${moved.label} is now a plugin. Install it to use ${moved.label}.`;
  const unavailable = async (): Promise<never> => {
    throw new Error(message);
  };
  return {
    definition: {
      id: moved.providerId,
      label: moved.label,
      description: message,
      defaultModeId: null,
      modes: [],
    },
    profileModels: [],
    additionalModels: [],
    profileModelsAreAdditive: false,
    enabled: true,
    derivedFromProviderId: null,
    createBaseClient: () => ({
      provider: moved.providerId,
      capabilities: { ...MOVED_PROVIDER_CAPABILITIES },
      createSession: unavailable,
      resumeSession: unavailable,
      fetchCatalog: unavailable,
      isAvailable: async () => false,
      isInstalled: () => false,
      getDiagnostic: async () => ({ diagnostic: message }),
    }),
    contract: UNSUPPORTED_PROVIDER_CONTRACT,
  };
}

interface DerivedPluginProvidersInput {
  logger: Logger;
  entries: Array<[string, RegisteredProviderDefinition]>;
  providerOverrides: Record<string, ProviderOverride>;
  resolvedProviders: Map<string, ResolvedProvider>;
  options: BuildProviderRegistryOptions;
  composition: BuildProviderRegistryOptions;
}

function addDerivedPluginProviders(input: DerivedPluginProvidersInput): void {
  for (const [provider, definition] of input.entries) {
    if (input.resolvedProviders.has(provider)) {
      throw new Error(`Plugin provider '${provider}' conflicts with a built-in provider`);
    }
    const override = input.providerOverrides[provider];
    if (!hasRequiredPluginConfiguration(definition, override)) continue;
    if (override?.extends) {
      input.logger.warn({ provider }, "Plugin provider shadowed by configured provider");
      continue;
    }
    const derived = createDerivedPluginProvider({
      logger: input.logger,
      provider,
      definition,
      derive: definition.derive!,
      override,
      resolvedProviders: input.resolvedProviders,
      options: input.options,
      composition: input.composition,
    });
    if (derived) input.resolvedProviders.set(provider, derived);
    else
      input.logger.warn({ provider }, "Plugin provider builds on an adapter that is unavailable");
  }
}

function addMovedProviderPlaceholders(
  resolvedProviders: Map<string, ResolvedProvider>,
  moved: readonly MovedProviderPlaceholder[] = [],
): void {
  for (const entry of moved) {
    if (!resolvedProviders.has(entry.providerId))
      resolvedProviders.set(entry.providerId, createMovedProviderPlaceholder(entry));
  }
}
