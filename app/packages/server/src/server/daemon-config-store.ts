// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  pickMcpConfigPatch,
  resolveMcpConfigPatch,
  type McpConfigPatch,
} from "../features/mcp/mcp-servers/index.js";
import type { createDaemonListeners } from "./listeners.js";
// The host-record getters below are synchronous and run per preview connection. One stat replaces
// the read plus zod parse they did on every call; keeping the stat synchronous preserves "fresh on
// the next call" for revocations without widening every caller to async.
// oxlint-disable-next-line paseo/no-sync-io
import { statSync } from "node:fs";
import {
  getConfigPath,
  loadPersistedConfig,
  loadPersistedConfigAsync,
  savePersistedConfig,
  savePersistedConfigAsync,
  type DaemonMcpServerConfig,
  type PersistedConfig,
} from "./persisted-config.js";
import { ProviderOverrideSchema } from "./agent/provider-launch-config.js";
import {
  convertLegacyClaudeUltracode,
  convertLegacyOptions,
  foldProfileFeatureValues,
  resolveAdapter,
  withLegacyProfileFeatureValues,
} from "./agent/option-controls.js";
import type { AgentProfile } from "@getpaseo/protocol/agent-profile";
import {
  MutableDaemonConfigSchema,
  MutableDaemonConfigPatchSchema,
} from "@getpaseo/protocol/messages";
import type { AgentSkillSelection } from "@getpaseo/protocol/messages";
import { RemoteDesktopConfigSchema } from "@getpaseo/protocol/host-settings";
import { DEFAULT_PREVIEW_IDLE_SETTINGS } from "@getpaseo/protocol/preview-idle";
import { CHAT_ARTIFACTS_DEFAULT_RETENTION_DAYS } from "@getpaseo/protocol/chat-artifacts";
import type { SpeechSettingsPatch } from "@getpaseo/protocol/speech/rpc-schemas";
import { mergeSpeechSettingsPatch, type SpeechSettingsOwner } from "./speech/speech-settings.js";
import { resolveWorktreeRetentionSettings } from "./worktree-retention/settings.js";
import {
  normalizeAmbleControl,
  normalizeComputerUseSettings,
  type ComputerUseSettings,
} from "../features/safety/computer-use/index.js";
import {
  applyRelaySettingsChange,
  assertRelayChangeUnlocked,
  type RelayLocks,
  type RelaySettingsChange,
} from "./relay-settings.js";
import { resolveDaemonToolsFromMutableConfig } from "./tools-config.js";
import { BUILTIN_TOOL_GROUPS } from "@getpaseo/protocol/tool-groups";

export type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";

type ChordsRunReflectionRecord = NonNullable<
  NonNullable<PersistedConfig["daemon"]>["chordsRunReflection"]
>;
type BotCheckpointRecord = NonNullable<NonNullable<PersistedConfig["daemon"]>["botCheckpoints"]>;
type BotCuratorRecord = NonNullable<NonNullable<PersistedConfig["daemon"]>["botCurator"]>;

type MutableDaemonConfig = import("@getpaseo/protocol/messages").MutableDaemonConfig;
type MutableDaemonConfigPatch = import("@getpaseo/protocol/messages").MutableDaemonConfigPatch;
type ProviderOverride = import("./agent/provider-launch-config.js").ProviderOverride;

/**
 * Host chat-performance preferences. Presence in the config advertises support to the
 * Performance settings page, so every field except chordsBotsOnOwnComputer (absent means on,
 * and only an explicit choice is stored) is reported with its default until it is changed.
 */
const HOST_PREFERENCE_DEFAULTS = {
  // Owner decision: provider CLIs update automatically (checked every 5 hours) unless turned off.
  autoUpdateProviderClis: true,
  autoArchiveFinishedSubagents: false,
  cleanUpAgentScratchFiles: false,
  autoContextHandoff: false,
  // Owner decision (2026-12-28): child replies and notices always steer the parent's running
  // turn unless changed.
  agentReplyDelivery: "always-steer",
  chatArtifactRetentionDays: CHAT_ARTIFACTS_DEFAULT_RETENTION_DAYS,
  loadOnlyVisibleChats: false,
  autoUnloadHiddenChats: true,
  hiddenChatUnloadGraceMinutes: 10,
  unloadChatsUnderMemoryPressure: false,
  idleChatUnloadAfterMinutes: 2,
  autoRestart: false,
  // Owner decision (2026-12-16): built in and on unless turned off.
  codeWarnings: true,
  // Off unless turned on (owner, 2027-01-01).
  labelPageText: false,
  notifyActiveClientFirst: false,
  // Owner decision (2026-12-30): chat recaps are off unless turned on.
  chatRecaps: false,
  autoCompactAtPercent: 0,
  // Owner decision (2026-12-30): updates wait for idle agents only when switched on.
  updateWhenIdle: false,
  // Absent or null means no monthly API spending cap (Nod-derived spend control).
  monthlyApiLimitUsd: null,
  maxRunningAgents: 0,
  worktreeDirectory: "",
  // "When a limit is hit": no default and no workspace choice until the owner makes one.
  whenUsageRunsOut: {},
  // Owner decision (2026-12-30): Amble takes its preview Simulator's input unless turned off.
  previewSimulatorControl: true,
} as const;
const HOST_PREFERENCE_KEYS = [
  ...(Object.keys(HOST_PREFERENCE_DEFAULTS) as (keyof typeof HOST_PREFERENCE_DEFAULTS)[]),
  "chordsBotsOnOwnComputer",
  "defaultSystemPrompt",
] as const;
type HostPreferenceKey = (typeof HOST_PREFERENCE_KEYS)[number];
type HostPreferences = Partial<Pick<MutableDaemonConfig, HostPreferenceKey>>;

function readHostPreferences(persisted: PersistedConfig): HostPreferences {
  const daemon = (persisted.daemon ?? {}) as Record<string, unknown>;
  const result: Record<string, unknown> = { ...HOST_PREFERENCE_DEFAULTS };
  for (const key of HOST_PREFERENCE_KEYS) {
    if (daemon[key] !== undefined) result[key] = daemon[key];
  }
  return result as HostPreferences;
}

function pickHostPreferencePatch(patch: MutableDaemonConfigPatch): HostPreferences {
  const picked: Record<string, unknown> = {};
  for (const key of HOST_PREFERENCE_KEYS) {
    if (patch[key] !== undefined) picked[key] = patch[key];
  }
  return picked as HostPreferences;
}

/** ADR-0448: retention settings live under `worktrees` in config.json, not `daemon`. */
type WorktreeRetentionFields = Pick<
  MutableDaemonConfig,
  "worktreeAutoCleanup" | "worktreeKeepCount"
>;

function readWorktreeRetention(persisted: PersistedConfig): WorktreeRetentionFields {
  const settings = resolveWorktreeRetentionSettings(persisted.worktrees);
  return {
    worktreeAutoCleanup: settings.autoCleanup,
    worktreeKeepCount: settings.keepCount,
  };
}

function pickWorktreeRetentionPatch(
  patch: MutableDaemonConfigPatch,
): Partial<WorktreeRetentionFields> {
  return {
    ...(patch.worktreeAutoCleanup !== undefined
      ? { worktreeAutoCleanup: patch.worktreeAutoCleanup }
      : {}),
    ...(patch.worktreeKeepCount !== undefined
      ? { worktreeKeepCount: patch.worktreeKeepCount }
      : {}),
  };
}

function mergeWorktreeRetentionPatch(
  persisted: PersistedConfig["worktrees"],
  patch: Partial<WorktreeRetentionFields>,
): PersistedConfig["worktrees"] {
  if (Object.keys(patch).length === 0) return persisted;
  return {
    ...persisted,
    ...(patch.worktreeAutoCleanup !== undefined ? { autoCleanup: patch.worktreeAutoCleanup } : {}),
    ...(patch.worktreeKeepCount !== undefined ? { keepCount: patch.worktreeKeepCount } : {}),
  };
}

type OrchestrationConfigPatch = import("@getpaseo/protocol/messages").OrchestrationConfigPatch;

interface SupportedMutableConfigPatch extends HostPreferences, Partial<WorktreeRetentionFields> {
  displayName?: string;
  relay?: { enabled?: boolean; requireProtectedSecurity?: boolean };
  mcp?: McpConfigPatch;
  // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
  tools?: {
    enabled?: boolean;
    groups?: {
      orchestration?: boolean;
      schedules?: boolean;
      changeRequests?: boolean;
      browser?: boolean;
      bots?: boolean;
      publishing?: boolean;
      remoteDesktop?: boolean;
      crossHost?: boolean;
      genui?: boolean;
      amble?: boolean;
    };
  };
  usage?: { enabled: boolean };
  // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
  browserTools?: { enabled?: boolean };
  providers?: MutableDaemonConfig["providers"];
  removeProviders?: string[];
  metadataGeneration?: Partial<MutableDaemonConfig["metadataGeneration"]>;
  autoArchiveAfterMerge?: boolean;
  enableTerminalAgentHooks?: boolean;
  idleRuntimeCleanup?: boolean;
  keepAgentsThroughRestart?: boolean;
  resumeOnStartup?: boolean;
  resumePrompt?: string;
  appendSystemPrompt?: string;
  defaultSystemPrompt?: boolean;
  terminalProfiles?: MutableDaemonConfig["terminalProfiles"];
  agentProfiles?: MutableDaemonConfig["agentProfiles"];
  remoteDesktop?: Partial<NonNullable<MutableDaemonConfig["remoteDesktop"]>>;
  previewIdle?: Partial<NonNullable<MutableDaemonConfig["previewIdle"]>>;
  orchestration?: OrchestrationConfigPatch;
  skills?: MutableDaemonConfig["skills"];
  pluginsEnabled?: boolean;
  plugins?: MutableDaemonConfig["plugins"];
  features?: SpeechSettingsPatch;
  /** Host remote-access policy (`features.remoteAccess`); persisted beside, not inside, the speech owner. */
  remoteAccess?: NonNullable<MutableDaemonConfig["features"]>["remoteAccess"];
  /**
   * COMPAT(peerCoordinationConfig): previous-release hosts persist and report `features.peerCoordination`
   * through this config API; the speech owner does not know the key, so it is routed beside it.
   * Remove after 2027-03-18 with the peerCoordination gate.
   */
  peerCoordination?: boolean;
}

const SPEECH_PERSISTED_PATHS = ["features.dictation", "features.voiceMode"];

interface LoggerLike {
  child(bindings: Record<string, unknown>): LoggerLike;
  info(...args: unknown[]): void;
}

export interface DaemonConfigChangeDetails {
  removedProviders: readonly string[];
}

export interface DaemonConfigReloadResult {
  appliedPaths: string[];
  restartRequiredPaths: string[];
  overrideControlledPaths: string[];
}

export interface DaemonConfigReloadSource {
  resolve(persisted: PersistedConfig): {
    mutable: MutableDaemonConfig;
    listen?: string;
    overrideControlledPaths: readonly string[];
  };
}

type ConfigListener = (config: MutableDaemonConfig, details: DaemonConfigChangeDetails) => void;
type ConfigApplyRollback = () => void;
type ConfigApplyListener = (
  config: MutableDaemonConfig,
  previous: MutableDaemonConfig,
  details: DaemonConfigChangeDetails,
) => ConfigApplyRollback;
type FieldChangeHandler = (value: unknown) => void;

interface AppliedFieldChange {
  handler: FieldChangeHandler;
  previousValue: unknown;
}

function getLogger(logger: LoggerLike | undefined): LoggerLike | undefined {
  return logger?.child({ module: "daemon-config-store" });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepMerge<T extends Record<string, unknown>>(
  current: T,
  patch: Record<string, unknown>,
): T {
  const next: Record<string, unknown> = { ...current };

  for (const [key, patchValue] of Object.entries(patch)) {
    if (patchValue === undefined) {
      continue;
    }
    const currentValue = next[key];
    if (isRecord(currentValue) && isRecord(patchValue)) {
      next[key] = deepMerge(currentValue, patchValue);
      continue;
    }
    next[key] = patchValue;
  }

  return next as T;
}

function omitProvidersFromConfig<T extends { providers?: Record<string, unknown> }>(
  config: T,
  providers: readonly string[],
): T {
  if (providers.length === 0 || !config.providers) {
    return config;
  }

  let changed = false;
  const nextProviders = { ...config.providers };
  for (const provider of providers) {
    if (provider in nextProviders) {
      delete nextProviders[provider];
      changed = true;
    }
  }

  return changed ? ({ ...config, providers: nextProviders } as T) : config;
}

/** Drops a removed provider's models from the orchestration choices. */
function omitOrchestrationProviders<T extends NonNullable<MutableDaemonConfig["orchestration"]>>(
  orchestration: Partial<T> | undefined,
  providers: readonly string[],
): Partial<T> | undefined {
  if (!orchestration || providers.length === 0) return orchestration;
  const removed = new Set(providers);
  const { orchestrator, subAgents } = orchestration;
  return {
    ...orchestration,
    ...(orchestrator && removed.has(orchestrator.provider) ? { orchestrator: null } : {}),
    ...(subAgents ? { subAgents: subAgents.filter((entry) => !removed.has(entry.provider)) } : {}),
  };
}

function omitMetadataGenerationProvidersFromConfig<
  T extends { metadataGeneration?: { providers?: Array<{ provider?: unknown }> } },
>(config: T, providers: readonly string[]): T {
  if (providers.length === 0 || !config.metadataGeneration?.providers) {
    return config;
  }

  const removedProviderIds = new Set(providers);
  const nextProviders = config.metadataGeneration.providers.filter((entry) => {
    return typeof entry.provider !== "string" || !removedProviderIds.has(entry.provider);
  });
  if (nextProviders.length === config.metadataGeneration.providers.length) {
    return config;
  }

  return {
    ...config,
    metadataGeneration: {
      ...config.metadataGeneration,
      providers: nextProviders,
    },
  } as T;
}

function normalizeMetadataGeneration<
  T extends { metadataGeneration?: { providers?: unknown[]; instructions?: string } },
>(config: T): T {
  const metadataGeneration = config.metadataGeneration;
  if (!metadataGeneration || metadataGeneration.instructions === undefined) {
    return config;
  }

  const trimmed = metadataGeneration.instructions.trim();
  const { instructions: _ignored, ...rest } = metadataGeneration;
  return {
    ...config,
    metadataGeneration: trimmed.length > 0 ? { ...rest, instructions: trimmed } : rest,
  };
}

function omitProvidersFromOverrides(
  overrides: Record<string, ProviderOverride> | undefined,
  providers: readonly string[],
): Record<string, ProviderOverride> | undefined {
  if (!overrides) {
    return undefined;
  }

  const nextOverrides = { ...overrides };
  for (const provider of providers) {
    delete nextOverrides[provider];
  }

  return Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined;
}

// COMPAT(agentProfileSystemPrompt): added in v0.17.6, remove after 2027-06-01.
// Apps predating `systemPrompt` omit the key when saving an edited profile; preserve
// the stored prompt unless the write explicitly sends `systemPrompt` (empty clears it).
function foldProfileSystemPrompt(
  profile: AgentProfile,
  stored: AgentProfile | undefined,
  source: "stored" | "client write",
): AgentProfile {
  if (profile.systemPrompt === undefined) {
    if (source === "client write" && stored?.systemPrompt) {
      return { ...profile, systemPrompt: stored.systemPrompt };
    }
    return profile;
  }
  const trimmed = profile.systemPrompt.trim();
  const { systemPrompt: _ignored, ...rest } = profile;
  return trimmed.length > 0 ? { ...rest, systemPrompt: trimmed } : rest;
}

/**
 * Profiles are held and persisted with `options` only, in the current keys: a profile is old
 * data entering, so it is converted for the adapter its provider runs on, which `config.json`'s
 * `providers` section names through `extends`.
 */
function foldConfigProfiles<T extends { agentProfiles?: AgentProfile[] }>(input: {
  config: T;
  providers: Record<string, ProviderOverride> | undefined;
  source: "stored" | "client write";
  held?: AgentProfile[];
}): T {
  const { config, providers, source, held = [] } = input;
  if (!config.agentProfiles) return config;
  const convert = (provider: string, options: Record<string, unknown> | undefined) =>
    convertLegacyOptions({
      provider: resolveAdapter({ provider, extendsOf: (id) => providers?.[id]?.extends }),
      options,
    });
  const identity = (_provider: string, options: Record<string, unknown> | undefined) => options;
  const foldWith = (profile: AgentProfile, convertWith: typeof convert) => {
    const stored = held.find((candidate) => candidate.id === profile.id);
    const folded = foldProfileFeatureValues<
      Pick<AgentProfile, "provider" | "options" | "featureValues">
    >({
      profile,
      stored,
      source,
      convert: convertWith,
    });
    const { providerOptions, ...converted } = convertLegacyClaudeUltracode(
      { ...folded, thinkingOptionId: profile.thinkingOptionId, providerOptions: folded.options },
      resolveAdapter({ provider: profile.provider, extendsOf: (id) => providers?.[id]?.extends }),
    );
    return foldProfileSystemPrompt(
      { ...(converted as AgentProfile), options: providerOptions },
      stored,
      source,
    );
  };
  return {
    ...config,
    agentProfiles: config.agentProfiles.map((profile) => {
      // A malformed value rejects a client write before anything is committed.
      if (source === "client write") return foldWith(profile, convert);
      try {
        return foldWith(profile, convert);
      } catch {
        // A hand-edited `config.json` value that cannot convert must not stop the daemon from
        // starting; it keeps its keys and is rejected when an agent is created from it.
        return foldWith(profile, identity);
      }
    }),
  };
}

/** The config API boundary: the unchanged app reads profile options from `featureValues`. */
export function toWireDaemonConfig(config: MutableDaemonConfig): MutableDaemonConfig {
  const reported = config.orchestration
    ? {
        ...config,
        orchestration: {
          ...config.orchestration,
          workerPermissionLevel: config.orchestration.workerPermissionLevel ?? null,
        },
      }
    : config;
  if (!reported.agentProfiles) return reported;
  return {
    ...reported,
    agentProfiles: reported.agentProfiles.map(withLegacyProfileFeatureValues),
  };
}

// Applied only when config.json changed them: the unset ones follow another relay setting, and a
// host embedded with its own relay address must not move on an unrelated reload.
const RELAY_ADDRESS_RELOAD_PATHS = new Set<string>([
  "daemon.relay.endpoint",
  "daemon.relay.publicEndpoint",
  "daemon.relay.useTls",
  "daemon.relay.publicUseTls",
]);

/**
 * The running relay addresses stay unless config.json changed one of them: a host embedded with its
 * own relay must not move on an unrelated reload.
 */
function keepUnchangedRelayAddresses(
  desired: MutableDaemonConfig,
  current: MutableDaemonConfig,
  changedPaths: readonly string[],
): MutableDaemonConfig {
  const addressChanged = changedPaths.some((path) => RELAY_ADDRESS_RELOAD_PATHS.has(path));
  if (addressChanged || !desired.relay || !current.relay) return desired;
  const { endpoint, publicEndpoint, useTls, publicUseTls } = current.relay;
  return {
    ...desired,
    relay: { ...desired.relay, endpoint, publicEndpoint, useTls, publicUseTls },
  };
}

function getValueAtPath(config: MutableDaemonConfig, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((value, segment) => (isRecord(value) ? value[segment] : undefined), config);
}

function isEqualValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const RELOADABLE_PATHS = [
  "daemon.displayName",
  "daemon.relay.enabled",
  "daemon.relay.requireProtectedSecurity",
  "daemon.relay.endpoint",
  "daemon.relay.publicEndpoint",
  "daemon.relay.useTls",
  "daemon.relay.publicUseTls",
  "daemon.mcp.enabled",
  "daemon.mcp.injectIntoAgents",
  "daemon.tools.enabled",
  "daemon.tools.groups.orchestration",
  "daemon.tools.groups.schedules",
  "daemon.tools.groups.changeRequests",
  "daemon.tools.groups.browser",
  "daemon.tools.groups.bots",
  "daemon.tools.groups.publishing",
  "daemon.tools.groups.remoteDesktop",
  "daemon.tools.groups.crossHost",
  "daemon.tools.groups.genui",
  "daemon.tools.groups.amble",
  "daemon.usage.enabled",
  "daemon.browserTools.enabled",
  "daemon.hostnames",
  "daemon.cors.allowedOrigins",
  "daemon.trustedProxies",
  "daemon.git.maxProcessesPerSecond",
  "daemon.git.maxProcessConcurrency",
  "daemon.autoArchiveAfterMerge",
  "daemon.enableTerminalAgentHooks",
  "daemon.autoUpdateProviderClis",
  "daemon.autoArchiveFinishedSubagents",
  "daemon.cleanUpAgentScratchFiles",
  "daemon.autoContextHandoff",
  "daemon.agentReplyDelivery",
  "daemon.chatArtifactRetentionDays",
  "daemon.loadOnlyVisibleChats",
  "daemon.autoUnloadHiddenChats",
  "daemon.hiddenChatUnloadGraceMinutes",
  "daemon.unloadChatsUnderMemoryPressure",
  "daemon.idleChatUnloadAfterMinutes",
  "daemon.autoRestart",
  "daemon.codeWarnings",
  "daemon.labelPageText",
  "daemon.notifyActiveClientFirst",
  "daemon.chatRecaps",
  "daemon.autoCompactAtPercent",
  "daemon.updateWhenIdle",
  "daemon.monthlyApiLimitUsd",
  "daemon.maxRunningAgents",
  "daemon.worktreeDirectory",
  "worktrees.autoCleanup",
  "worktrees.keepCount",
  "daemon.whenUsageRunsOut",
  "daemon.chordsBotsOnOwnComputer",
  "daemon.appendSystemPrompt",
  "daemon.defaultSystemPrompt",
  "daemon.terminalProfiles",
  "daemon.agentProfiles",
  "daemon.remoteDesktop",
  "daemon.previewIdle",
  "daemon.previewSimulatorControl",
  "app.baseUrl",
  "agents.idleRuntimeCleanup",
  "agents.keepAgentsThroughRestart",
  "agents.resumeOnStartup",
  "agents.resumePrompt",
  "agents.providers",
  "agents.catalogRefreshTimeoutMs",
  "agents.metadataGeneration",
  "agents.skills.selection",
  "agents.orchestration",
  "pluginsEnabled",
] as const;

const PERSISTED_TO_MUTABLE_PATH = new Map<string, string>([
  ["daemon.displayName", "displayName"],
  ["daemon.relay.enabled", "relay.enabled"],
  ["daemon.relay.requireProtectedSecurity", "relay.requireProtectedSecurity"],
  ["daemon.relay.endpoint", "relay.endpoint"],
  ["daemon.relay.publicEndpoint", "relay.publicEndpoint"],
  ["daemon.relay.useTls", "relay.useTls"],
  ["daemon.relay.publicUseTls", "relay.publicUseTls"],
  ["daemon.mcp.enabled", "mcp.enabled"],
  ["daemon.mcp.injectIntoAgents", "mcp.injectIntoAgents"],
  ["daemon.tools.enabled", "tools.enabled"],
  ["daemon.tools.groups.orchestration", "tools.groups.orchestration"],
  ["daemon.tools.groups.schedules", "tools.groups.schedules"],
  ["daemon.tools.groups.changeRequests", "tools.groups.changeRequests"],
  ["daemon.tools.groups.browser", "tools.groups.browser"],
  ["daemon.tools.groups.bots", "tools.groups.bots"],
  ["daemon.tools.groups.publishing", "tools.groups.publishing"],
  ["daemon.tools.groups.remoteDesktop", "tools.groups.remoteDesktop"],
  ["daemon.tools.groups.crossHost", "tools.groups.crossHost"],
  ["daemon.tools.groups.genui", "tools.groups.genui"],
  ["daemon.tools.groups.amble", "tools.groups.amble"],
  ["daemon.usage.enabled", "usage.enabled"],
  ["daemon.browserTools.enabled", "browserTools.enabled"],
  ["daemon.hostnames", "hostnames"],
  ["daemon.cors.allowedOrigins", "cors.allowedOrigins"],
  ["daemon.trustedProxies", "trustedProxies"],
  ["daemon.git.maxProcessesPerSecond", "git.maxProcessesPerSecond"],
  ["daemon.git.maxProcessConcurrency", "git.maxProcessConcurrency"],
  ["daemon.autoArchiveAfterMerge", "autoArchiveAfterMerge"],
  ["daemon.enableTerminalAgentHooks", "enableTerminalAgentHooks"],
  ["daemon.autoUpdateProviderClis", "autoUpdateProviderClis"],
  ["daemon.autoArchiveFinishedSubagents", "autoArchiveFinishedSubagents"],
  ["daemon.cleanUpAgentScratchFiles", "cleanUpAgentScratchFiles"],
  ["daemon.autoContextHandoff", "autoContextHandoff"],
  ["daemon.agentReplyDelivery", "agentReplyDelivery"],
  ["daemon.chatArtifactRetentionDays", "chatArtifactRetentionDays"],
  ["daemon.loadOnlyVisibleChats", "loadOnlyVisibleChats"],
  ["daemon.autoUnloadHiddenChats", "autoUnloadHiddenChats"],
  ["daemon.hiddenChatUnloadGraceMinutes", "hiddenChatUnloadGraceMinutes"],
  ["daemon.unloadChatsUnderMemoryPressure", "unloadChatsUnderMemoryPressure"],
  ["daemon.idleChatUnloadAfterMinutes", "idleChatUnloadAfterMinutes"],
  ["daemon.autoRestart", "autoRestart"],
  ["daemon.codeWarnings", "codeWarnings"],
  ["daemon.labelPageText", "labelPageText"],
  ["daemon.notifyActiveClientFirst", "notifyActiveClientFirst"],
  ["daemon.chatRecaps", "chatRecaps"],
  ["daemon.autoCompactAtPercent", "autoCompactAtPercent"],
  ["daemon.updateWhenIdle", "updateWhenIdle"],
  ["daemon.monthlyApiLimitUsd", "monthlyApiLimitUsd"],
  ["daemon.maxRunningAgents", "maxRunningAgents"],
  ["daemon.worktreeDirectory", "worktreeDirectory"],
  ["worktrees.autoCleanup", "worktreeAutoCleanup"],
  ["worktrees.keepCount", "worktreeKeepCount"],
  ["daemon.whenUsageRunsOut", "whenUsageRunsOut"],
  ["daemon.chordsBotsOnOwnComputer", "chordsBotsOnOwnComputer"],
  ["daemon.appendSystemPrompt", "appendSystemPrompt"],
  ["daemon.defaultSystemPrompt", "defaultSystemPrompt"],
  ["daemon.terminalProfiles", "terminalProfiles"],
  ["daemon.agentProfiles", "agentProfiles"],
  ["daemon.remoteDesktop", "remoteDesktop"],
  ["daemon.previewIdle", "previewIdle"],
  ["daemon.previewSimulatorControl", "previewSimulatorControl"],
  ["app.baseUrl", "app.baseUrl"],
  ["agents.idleRuntimeCleanup", "idleRuntimeCleanup"],
  ["agents.keepAgentsThroughRestart", "keepAgentsThroughRestart"],
  ["agents.resumeOnStartup", "resumeOnStartup"],
  ["agents.resumePrompt", "resumePrompt"],
  ["agents.providers", "providers"],
  ["agents.catalogRefreshTimeoutMs", "catalogRefreshTimeoutMs"],
  ["agents.metadataGeneration", "metadataGeneration"],
  ["agents.skills.selection", "skills.selection"],
  ["agents.orchestration", "orchestration"],
  ["pluginsEnabled", "pluginsEnabled"],
]);

// COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
// Legacy mcp/browserTools paths mirror into daemon.tools on the mutable snapshot;
// only report the persisted leaf that actually changed on disk during reload.
const ALIASED_TOOL_RELOAD_PATHS = new Set<string>([
  "daemon.mcp.enabled",
  "daemon.mcp.injectIntoAgents",
  "daemon.browserTools.enabled",
  "daemon.tools.enabled",
  "daemon.tools.groups.browser",
]);

function pathBelongsTo(path: string, owner: string): boolean {
  return path === owner || path.startsWith(`${owner}.`);
}

function diffPaths(previous: unknown, next: unknown, prefix = ""): string[] {
  if (isEqualValue(previous, next)) return [];
  if (!isRecord(previous) || !isRecord(next)) {
    if (isRecord(previous)) return leafPaths(previous, prefix);
    if (isRecord(next)) return leafPaths(next, prefix);
    return prefix ? [prefix] : [];
  }

  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return Array.from(keys).flatMap((key) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return diffPaths(previous[key], next[key], path);
  });
}

function leafPaths(record: Record<string, unknown>, prefix: string): string[] {
  return Object.entries(record).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return isRecord(value) ? leafPaths(value, path) : [path];
  });
}

function compactOwnedPaths(paths: readonly string[], owners: readonly string[]): string[] {
  const compacted = new Set<string>();
  for (const path of paths) {
    const owner = owners.find((candidate) => pathBelongsTo(path, candidate));
    compacted.add(owner ?? path);
  }
  return Array.from(compacted).sort();
}

function pickRelayPatch(
  relay: MutableDaemonConfigPatch["relay"],
): Pick<SupportedMutableConfigPatch, "relay"> {
  const picked: NonNullable<SupportedMutableConfigPatch["relay"]> = {
    ...(relay?.enabled !== undefined ? { enabled: relay.enabled } : {}),
    ...(relay?.requireProtectedSecurity !== undefined
      ? { requireProtectedSecurity: relay.requireProtectedSecurity }
      : {}),
  };
  return Object.keys(picked).length > 0 ? { relay: picked } : {};
}

function pickMetadataGenerationPatch(
  metadataGeneration: MutableDaemonConfigPatch["metadataGeneration"],
): Pick<SupportedMutableConfigPatch, "metadataGeneration"> {
  const picked: NonNullable<SupportedMutableConfigPatch["metadataGeneration"]> = {
    ...(metadataGeneration?.providers !== undefined
      ? { providers: metadataGeneration.providers }
      : {}),
    ...(metadataGeneration?.instructions !== undefined
      ? { instructions: metadataGeneration.instructions }
      : {}),
  };
  return Object.keys(picked).length > 0 ? { metadataGeneration: picked } : {};
}

function mergePatchedToolGroups(
  currentGroups: ReturnType<typeof resolveDaemonToolsFromMutableConfig>["groups"],
  patch: Pick<SupportedMutableConfigPatch, "tools" | "browserTools">,
) {
  const patchGroups = patch.tools?.groups;
  const merged = { ...currentGroups };
  for (const group of BUILTIN_TOOL_GROUPS) merged[group] = patchGroups?.[group] ?? merged[group];
  merged.browser = patchGroups?.browser ?? patch.browserTools?.enabled ?? currentGroups.browser;
  return merged;
}

function syncToolsConfigOnMerged(
  merged: MutableDaemonConfig,
  current: MutableDaemonConfig,
  patch: Pick<SupportedMutableConfigPatch, "tools" | "mcp" | "browserTools">,
): void {
  const hasToolsChange =
    patch.tools !== undefined ||
    patch.mcp?.injectIntoAgents !== undefined ||
    patch.browserTools?.enabled !== undefined;
  if (!hasToolsChange) return;
  const currentTools = resolveDaemonToolsFromMutableConfig(current);
  const nextTools = {
    enabled: patch.tools?.enabled ?? patch.mcp?.injectIntoAgents ?? currentTools.enabled,
    groups: mergePatchedToolGroups(currentTools.groups, patch),
  };
  merged.tools = nextTools;
  // COMPAT(legacyToolsConfig): added in v0.18.2, keep legacy wire fields synced for older clients.
  merged.mcp = { ...merged.mcp, injectIntoAgents: nextTools.enabled };
  merged.browserTools = { ...merged.browserTools, enabled: nextTools.groups.browser };
}

function mergeToolsDaemonPatch(
  next: NonNullable<PersistedConfig["daemon"]>,
  patch: Pick<SupportedMutableConfigPatch, "tools" | "mcp" | "browserTools">,
): void {
  if (patch.tools !== undefined) {
    next.tools = {
      ...next.tools,
      ...(patch.tools.enabled !== undefined ? { enabled: patch.tools.enabled } : {}),
      ...(patch.tools.groups ? { groups: { ...next.tools?.groups, ...patch.tools.groups } } : {}),
    };
  }
  // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
  if (patch.mcp?.injectIntoAgents !== undefined) {
    next.mcp = { ...next.mcp, injectIntoAgents: patch.mcp.injectIntoAgents };
    if (patch.tools?.enabled === undefined && next.tools !== undefined) {
      next.tools = { ...next.tools, enabled: patch.mcp.injectIntoAgents };
    }
  }
  // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
  if (patch.browserTools?.enabled !== undefined) {
    next.browserTools = { ...next.browserTools, enabled: patch.browserTools.enabled };
    if (patch.tools?.groups?.browser === undefined && next.tools?.groups?.browser !== undefined) {
      next.tools = {
        ...next.tools,
        groups: { ...next.tools.groups, browser: patch.browserTools.enabled },
      };
    }
  }
}

function pickToolsPatch(
  tools: MutableDaemonConfigPatch["tools"],
): Pick<SupportedMutableConfigPatch, "tools"> {
  if (!tools) return {};
  const groups: NonNullable<NonNullable<SupportedMutableConfigPatch["tools"]>["groups"]> = {};
  for (const group of BUILTIN_TOOL_GROUPS) {
    const enabled = tools.groups?.[group];
    if (enabled !== undefined) groups[group] = enabled;
  }
  const picked: NonNullable<SupportedMutableConfigPatch["tools"]> = {
    ...(tools.enabled !== undefined ? { enabled: tools.enabled } : {}),
    ...(Object.keys(groups).length > 0 ? { groups } : {}),
  };
  return Object.keys(picked).length > 0 ? { tools: picked } : {};
}

function pickSupportedPatchFields(patch: MutableDaemonConfigPatch): SupportedMutableConfigPatch {
  return {
    ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
    ...pickRelayPatch(patch.relay),
    ...pickToolsPatch(patch.tools),
    usage: patch.usage,
    ...(pickMcpConfigPatch(patch.mcp) ? { mcp: pickMcpConfigPatch(patch.mcp) } : {}),
    ...(patch.browserTools?.enabled !== undefined
      ? { browserTools: { enabled: patch.browserTools.enabled } }
      : {}),
    ...(patch.providers !== undefined ? { providers: patch.providers } : {}),
    ...(patch.removeProviders !== undefined ? { removeProviders: patch.removeProviders } : {}),
    ...pickMetadataGenerationPatch(patch.metadataGeneration),
    ...(patch.autoArchiveAfterMerge !== undefined
      ? { autoArchiveAfterMerge: patch.autoArchiveAfterMerge }
      : {}),
    ...(patch.enableTerminalAgentHooks !== undefined
      ? { enableTerminalAgentHooks: patch.enableTerminalAgentHooks }
      : {}),
    ...pickHostPreferencePatch(patch),
    ...pickWorktreeRetentionPatch(patch),
    ...restartRecoveryPatch(patch),
    ...(patch.idleRuntimeCleanup !== undefined
      ? { idleRuntimeCleanup: patch.idleRuntimeCleanup }
      : {}),
    ...(patch.appendSystemPrompt !== undefined
      ? { appendSystemPrompt: patch.appendSystemPrompt }
      : {}),
    ...(patch.terminalProfiles !== undefined ? { terminalProfiles: patch.terminalProfiles } : {}),
    ...(patch.agentProfiles !== undefined ? { agentProfiles: patch.agentProfiles } : {}),
    ...(patch.remoteDesktop !== undefined ? { remoteDesktop: patch.remoteDesktop } : {}),
    ...(patch.previewIdle !== undefined ? { previewIdle: patch.previewIdle } : {}),
    ...(patch.orchestration !== undefined ? { orchestration: patch.orchestration } : {}),
    ...(patch.pluginsEnabled !== undefined ? { pluginsEnabled: patch.pluginsEnabled } : {}),
    ...(patch.plugins !== undefined ? { plugins: patch.plugins } : {}),
    ...pickFeaturesPatch(patch),
  };
}

function pickFeaturesPatch(
  patch: MutableDaemonConfigPatch,
): Pick<SupportedMutableConfigPatch, "features" | "remoteAccess" | "peerCoordination"> {
  if (patch.features === undefined) return {};
  const { remoteAccess, peerCoordination, ...speech } = patch.features;
  return {
    ...(Object.keys(speech).length > 0 ? { features: speech as SpeechSettingsPatch } : {}),
    ...(remoteAccess !== undefined ? { remoteAccess } : {}),
    ...(peerCoordination !== undefined ? { peerCoordination } : {}),
  };
}

export function applyMutableProviderConfigToOverrides(
  baseOverrides: Record<string, ProviderOverride> | undefined,
  mutableProviders: MutableDaemonConfig["providers"] | undefined,
): Record<string, ProviderOverride> | undefined {
  if (!baseOverrides && (!mutableProviders || Object.keys(mutableProviders).length === 0)) {
    return undefined;
  }

  const nextOverrides: Record<string, ProviderOverride> = { ...baseOverrides };
  for (const [providerId, providerConfig] of Object.entries(mutableProviders ?? {})) {
    const previousOverride = nextOverrides[providerId];
    const parsedOverride = ProviderOverrideSchema.strip().parse(providerConfig);
    nextOverrides[providerId] = withNormalizedShownModels({
      ...previousOverride,
      ...parsedOverride,
      ...(parsedOverride.paseoTools
        ? {
            paseoTools: {
              ...previousOverride?.paseoTools,
              ...parsedOverride.paseoTools,
            },
          }
        : {}),
    });
  }

  return nextOverrides;
}

/** Shown models keep their first-picked order; an empty list means show every model. */
function withNormalizedShownModels<T extends { shownModels?: string[] }>(provider: T): T {
  if (provider.shownModels === undefined) return provider;
  const { shownModels, ...rest } = provider;
  const unique = [...new Set(shownModels)];
  return (unique.length > 0 ? { ...rest, shownModels: unique } : rest) as T;
}

function withNormalizedProvidersShownModels(
  providers: MutableDaemonConfig["providers"],
): MutableDaemonConfig["providers"] {
  return Object.fromEntries(
    Object.entries(providers).map(([providerId, provider]) => [
      providerId,
      withNormalizedShownModels(provider),
    ]),
  );
}

export interface DaemonPasswordReloadOwner {
  reloadFromPersisted(persistedHash: string | undefined): { changed: boolean };
}

export class DaemonConfigStore {
  private mutations: Promise<unknown> = Promise.resolve();
  private current: MutableDaemonConfig;
  private readonly paseoHome: string;
  private readonly logger: LoggerLike | undefined;
  private readonly changeListeners = new Set<ConfigListener>();
  private readonly applyListeners = new Set<ConfigApplyListener>();
  private readonly fieldChangeHandlers = new Map<string, Set<FieldChangeHandler>>();
  private readonly relayEnabledMutable: boolean;
  private readonly relayLocks: RelayLocks;
  private readonly reloadSource: DaemonConfigReloadSource | undefined;
  private readonly startupPersisted: PersistedConfig;
  private readonly startupPluginEntries = new Map<string, unknown>();
  private readonly speechOwner: SpeechSettingsOwner | undefined;
  private passwordOwner?: DaemonPasswordReloadOwner;
  private listeners?: ReturnType<typeof createDaemonListeners>;
  private lastKnownPersisted: PersistedConfig;
  private persistedRead: { signature: string | null; config: PersistedConfig } | undefined;

  constructor(
    paseoHome: string,
    initial: MutableDaemonConfig,
    logger?: LoggerLike,
    options: {
      relayEnabledMutable?: boolean;
      relayLocks?: RelayLocks;
      reloadSource?: DaemonConfigReloadSource;
      startupPersisted?: PersistedConfig;
      speech?: SpeechSettingsOwner;
    } = {},
  ) {
    this.paseoHome = paseoHome;
    this.logger = getLogger(logger);
    this.relayEnabledMutable = options.relayEnabledMutable ?? true;
    this.relayLocks = options.relayLocks ?? {};
    this.reloadSource = options.reloadSource;
    this.speechOwner = options.speech;
    this.startupPersisted = options.startupPersisted ?? loadPersistedConfig(paseoHome, this.logger);
    this.lastKnownPersisted = this.startupPersisted;
    // An Off agent limit saved as 0 is removed on start: saving leaves it out.
    if (this.startupPersisted.daemon?.maxRunningAgents === 0) {
      savePersistedConfig(paseoHome, loadPersistedConfig(paseoHome, this.logger), this.logger);
    }
    this.current = MutableDaemonConfigSchema.parse({
      ...foldConfigProfiles({ config: initial, providers: initial.providers, source: "stored" }),
      relay: initial.relay ?? { enabled: true },
      ...readHostPreferences(this.startupPersisted),
      ...readWorktreeRetention(this.startupPersisted),
      previewIdle: initial.previewIdle ??
        this.startupPersisted.daemon?.previewIdle ?? { ...DEFAULT_PREVIEW_IDLE_SETTINGS },
      ...this.readSpeech(this.startupPersisted),
    });
  }

  public get(): MutableDaemonConfig {
    return this.current;
  }

  /**
   * Records the last automatic provider CLI check for Settings. This is host-reported status,
   * not a setting: it stays out of persisted config and the client patch schema, and the change
   * is broadcast so an open Settings screen updates without polling.
   */
  public reportAutomaticProviderUpdateStatus(
    status: NonNullable<MutableDaemonConfig["autoUpdateProviderClisStatus"]>,
  ): void {
    const next = MutableDaemonConfigSchema.parse({
      ...this.current,
      autoUpdateProviderClisStatus: status,
    });
    this.applyReplacement(next, { removedProviders: [] });
  }

  /**
   * Current persisted config for the host-owned records below. Read fresh on every call so an
   * external edit (including a revocation) is visible on the next call; there is no TTL.
   * The file is re-parsed only when its stat signature changes. These getters run per preview
   * connection and per owner-LAN selection, so an unconditional read plus zod parse was a
   * main-thread hot spot (docs/implementation/daemon-event-loop-stalls-20261125.md).
   * Treat the returned object as read-only: repeated calls return the same instance.
   */
  private readPersisted(): PersistedConfig {
    const signature = persistedFileSignature(this.paseoHome);
    if (this.persistedRead && this.persistedRead.signature === signature) {
      return this.persistedRead.config;
    }
    const config = loadPersistedConfig(this.paseoHome, this.logger);
    // The load itself can create or tighten the file, so the cached signature has to be
    // taken afterwards; otherwise the next read looks changed and parses it again.
    this.persistedRead = { signature: persistedFileSignature(this.paseoHome), config };
    return config;
  }

  private saveHostRecord(next: PersistedConfig): void {
    savePersistedConfig(this.paseoHome, next, this.logger);
  }

  /**
   * Raw persisted owner-LAN value. `undefined` means the owner never chose; it is
   * not the same as `{ enabled: false }`. `OwnerLanSettings` turns absence into
   * the enabled-by-default behavior and never writes a value on its own.
   */
  /** Host-scoped deployment targets (address only; the credential lives in an owner-only file). */
  public getDeploymentTargets(): NonNullable<PersistedConfig["deploymentTargets"]> {
    return [...(this.readPersisted().deploymentTargets ?? [])];
  }

  public saveDeploymentTargets(
    targets: Readonly<NonNullable<PersistedConfig["deploymentTargets"]>>,
  ): void {
    const current = this.readPersisted();
    this.saveHostRecord({ ...current, deploymentTargets: [...targets] });
  }

  public getOwnerLan() {
    return this.readPersisted().daemon?.ownerLan;
  }

  /** Absence adopts the owner-LAN connection in PreviewLanSettings; an explicit disable stays. */
  public getPreviewLan() {
    return this.readPersisted().daemon?.previewLan;
  }

  public savePreviewLan(
    selection: NonNullable<NonNullable<PersistedConfig["daemon"]>["previewLan"]>,
  ): void {
    const current = this.readPersisted();
    this.saveHostRecord({ ...current, daemon: { ...current.daemon, previewLan: selection } });
  }

  public saveOwnerLan(
    selection: NonNullable<NonNullable<PersistedConfig["daemon"]>["ownerLan"]>,
  ): void {
    const current = this.readPersisted();
    this.saveHostRecord({ ...current, daemon: { ...current.daemon, ownerLan: selection } });
  }

  /**
   * Host-owned locked-host remote-session opt-in. Default OFF: absence, a missing
   * block, or a non-true value all read as disabled. Only written through the
   * host-local owner route; deliberately not part of the client-mutable patch surface.
   */
  public getLockedHost(): boolean {
    return this.readPersisted().features?.lockedHost?.enabled === true;
  }

  public saveLockedHost(enabled: boolean): void {
    const current = this.readPersisted();
    this.saveHostRecord({
      ...current,
      features: { ...current.features, lockedHost: { ...current.features?.lockedHost, enabled } },
    });
  }

  public getLockedDesktop(): boolean {
    return this.readPersisted().features?.lockedHost?.desktopEnabled === true;
  }

  public saveLockedDesktop(desktopEnabled: boolean): void {
    const current = this.readPersisted();
    this.saveHostRecord({
      ...current,
      features: {
        ...current.features,
        lockedHost: { ...current.features?.lockedHost, desktopEnabled },
      },
    });
  }

  /** Host-owned overlay reconnect consent. Default OFF; applied on the next host start. */
  public getOwnerOverlay(): boolean {
    return this.readPersisted().features?.ownerOverlay?.enabled === true;
  }

  public saveOwnerOverlay(enabled: boolean): void {
    const current = this.readPersisted();
    this.saveHostRecord({
      ...current,
      features: { ...current.features, ownerOverlay: { enabled } },
    });
  }

  /**
   * Host-owned "disconnect from the web" gate for the relay. Default ON: absence
   * or a non-false value keeps the relay available. Written only through the
   * host-local owner route, so a paired client cannot re-enable web access.
   */
  public getWebAccess(): boolean {
    return this.readPersisted().daemon?.webAccess?.enabled !== false;
  }

  public saveWebAccess(enabled: boolean): void {
    const current = this.readPersisted();
    this.saveHostRecord({ ...current, daemon: { ...current.daemon, webAccess: { enabled } } });
  }

  /**
   * COMPAT(botRunReflection): host-owned Chords end-of-run reflection setting. Default OFF;
   * absence reads as off. Written only through the owner-only `bot.run-reflection` RPC and not
   * part of the client-mutable patch surface.
   */
  public getChordsRunReflection(): ChordsRunReflectionRecord | undefined {
    return this.readPersisted().daemon?.chordsRunReflection;
  }

  public saveChordsRunReflection(next: ChordsRunReflectionRecord): void {
    const current = this.readPersisted();
    this.saveHostRecord({
      ...current,
      daemon: { ...current.daemon, chordsRunReflection: next },
    });
  }

  /**
   * ADR-0319: host-owned Bot checkpoint setting. Default OFF; written only by the owner-only
   * `bot.bot-checkpoints` RPC, never by the paired-client config patch.
   */
  public getBotCheckpoints(): BotCheckpointRecord | undefined {
    return this.readPersisted().daemon?.botCheckpoints;
  }

  public saveBotCheckpoints(next: BotCheckpointRecord): void {
    const current = this.readPersisted();
    this.saveHostRecord({ ...current, daemon: { ...current.daemon, botCheckpoints: next } });
  }

  /** ADR-0319: host-owned curator setting and pins. Default OFF. */
  public getBotCurator(): BotCuratorRecord | undefined {
    return this.readPersisted().daemon?.botCurator;
  }

  public saveBotCurator(next: BotCuratorRecord): void {
    const current = this.readPersisted();
    this.saveHostRecord({ ...current, daemon: { ...current.daemon, botCurator: next } });
  }

  /**
   * Host-owned desktop-control permission for agents. Default OFF: absence or
   * anything other than an explicit `true` denies.
   */
  public getComputerUse(): ComputerUseSettings {
    return normalizeComputerUseSettings(this.readPersisted().daemon?.computerUse);
  }

  public saveComputerUse(settings: ComputerUseSettings): void {
    const current = this.readPersisted();
    this.saveHostRecord({
      ...current,
      daemon: {
        ...current.daemon,
        computerUse: {
          enabled: settings.enabled,
          appAllowlist: settings.appAllowlist,
          ambleControl: normalizeAmbleControl(settings.ambleControl),
        },
      },
    });
  }

  /** Agent control of this computer through remote desktop (ADR-0165). Only an explicit `true` allows. */
  public getAgentDesktopControl(): boolean {
    return this.readPersisted().daemon?.agentRemoteDesktop?.enabled === true;
  }

  public saveAgentDesktopControl(enabled: boolean): void {
    const current = this.readPersisted();
    this.saveHostRecord({
      ...current,
      daemon: { ...current.daemon, agentRemoteDesktop: { enabled } },
    });
  }

  public patch(
    partial:
      | MutableDaemonConfigPatch
      | ((current: MutableDaemonConfig) => MutableDaemonConfigPatch),
    workerPermissionOwner?: () => boolean,
  ): Promise<MutableDaemonConfig> {
    return this.enqueue(() =>
      this.applySupportedPatch(
        pickSupportedPatchFields(
          MutableDaemonConfigPatchSchema.parse(
            typeof partial === "function" ? partial(this.current) : partial,
          ),
        ),
        workerPermissionOwner,
      ),
    );
  }

  public setAgentSkillSelection(selection: AgentSkillSelection): Promise<MutableDaemonConfig> {
    return this.enqueue(() => this.applySupportedPatch({ skills: { selection } }));
  }

  /**
   * Synchronous patch for callers that must read the result in the same tick (provider account
   * bookkeeping). It persists with the sync writer and bypasses the async mutation queue, so it
   * must not be used for patches that can race a queued async patch of the same keys.
   */
  public patchSync(partial: MutableDaemonConfigPatch): MutableDaemonConfig {
    const prepared = this.preparePatch(
      pickSupportedPatchFields(MutableDaemonConfigPatchSchema.parse(partial)),
    );
    if (!prepared) return this.current;
    const persisted = loadPersistedConfig(this.paseoHome, this.logger);
    const knownNext = this.mergePersisted(prepared, this.lastKnownPersisted);
    savePersistedConfig(this.paseoHome, this.mergePersisted(prepared, persisted), this.logger);
    try {
      this.commitPatch(prepared, knownNext);
    } catch (error) {
      savePersistedConfig(this.paseoHome, persisted, this.logger);
      throw error;
    }
    return this.current;
  }

  /** Atomically restore one provider override after a failed managed CLI activation. */
  public restoreProviderIf(provider: string, activated: string, previous: string): boolean {
    if (JSON.stringify(this.current.providers?.[provider] ?? null) !== activated) return false;
    const prior = previous === "null" ? null : ProviderOverrideSchema.parse(JSON.parse(previous));
    const withProvider = (providers: Record<string, ProviderOverride> | undefined) => {
      const next = { ...providers };
      if (prior === null) delete next[provider];
      else next[provider] = prior;
      return next;
    };
    const next = MutableDaemonConfigSchema.parse({
      ...this.current,
      providers: withProvider(this.current.providers),
    });
    const withPersistedProvider = (config: PersistedConfig): PersistedConfig => ({
      ...config,
      agents: {
        ...config.agents,
        providers: withProvider(
          config.agents?.providers as Record<string, ProviderOverride> | undefined,
        ),
      } as PersistedConfig["agents"],
    });
    const persistedBefore = loadPersistedConfig(this.paseoHome, this.logger);
    if (JSON.stringify(persistedBefore.agents?.providers?.[provider] ?? null) !== activated)
      return false;
    const persistedNext = withPersistedProvider(persistedBefore);
    const knownNext = withPersistedProvider(this.lastKnownPersisted);
    savePersistedConfig(this.paseoHome, persistedNext, this.logger);
    try {
      this.applyReplacement(next, { removedProviders: prior === null ? [provider] : [] });
      this.lastKnownPersisted = knownNext;
    } catch (error) {
      savePersistedConfig(this.paseoHome, persistedBefore, this.logger);
      throw error;
    }
    return true;
  }

  private mergePersisted(prepared: PreparedPatch, source: PersistedConfig): PersistedConfig {
    return mergeMutablePatchIntoPersistedConfig({
      persisted: source,
      patch: prepared.patch,
      removeProviders: prepared.removedProviders,
      persistRelayEnabled: this.relayEnabledMutable,
      pluginsBeforePatch: this.current.plugins ?? {},
    });
  }

  private commitPatch(prepared: PreparedPatch, knownNext: PersistedConfig): void {
    const speechChanged = this.speechPersistedChanged(this.lastKnownPersisted, knownNext);
    if (prepared.configChanged) {
      this.applyReplacement(prepared.next, { removedProviders: prepared.removedProviders });
    }
    this.lastKnownPersisted = knownNext;
    if (speechChanged) this.speechOwner?.apply(knownNext);
  }

  private foldPatchProfiles<
    T extends { agentProfiles?: AgentProfile[]; providers?: Record<string, ProviderOverride> },
  >(submittedPatch: T): T {
    return foldConfigProfiles({
      config: submittedPatch,
      // The provider graph this request will commit, so `extends` survives a partial edit.
      providers: deepMerge(this.current.providers ?? {}, submittedPatch.providers ?? {}),
      source: "client write",
      held: this.current.agentProfiles,
    });
  }

  /** Validates a supported patch and computes the next config; null when nothing would change. */
  private preparePatch(
    parsedPatch: SupportedMutableConfigPatch,
    workerPermissionOwner?: () => boolean,
  ): PreparedPatch | null {
    if (
      parsedPatch.orchestration?.workerPermissionLevel !== undefined &&
      !workerPermissionOwner?.()
    )
      throw new Error("Only the computer owner can set orchestration permissions.");
    if (parsedPatch.relay?.enabled !== undefined && !this.relayEnabledMutable) {
      throw new Error(
        "Relay is controlled by a daemon launch override. Remove PASEO_RELAY_ENABLED or the relay CLI flag before changing it here.",
      );
    }
    const { removeProviders = [], ...submittedPatch } = parsedPatch;
    const patch = resolveMcpConfigPatch(this.current.mcp, this.foldPatchProfiles(submittedPatch));
    const {
      features: speechPatch,
      remoteAccess: remoteAccessPatch,
      peerCoordination: peerCoordinationPatch,
      ...configPatch
    } = patch;
    const removedProviders = Array.from(new Set(removeProviders));
    const merged = deepMerge(this.current, configPatch);
    if (configPatch.mcp?.servers !== undefined) {
      // Replace wholesale so a removed server does not survive the deep merge.
      const { servers: _previous, ...mcpRest } = merged.mcp ?? {};
      merged.mcp =
        Object.keys(configPatch.mcp.servers).length > 0
          ? { ...mcpRest, servers: configPatch.mcp.servers }
          : mcpRest;
    }
    // The patch carries the whole "When a limit is hit" choice, so a removed choice is removed.
    if (configPatch.whenUsageRunsOut !== undefined)
      merged.whenUsageRunsOut = configPatch.whenUsageRunsOut;
    merged.providers = withNormalizedProvidersShownModels(merged.providers);
    syncToolsConfigOnMerged(merged, this.current, patch);
    if (speechPatch !== undefined) Object.assign(merged, this.readPatchedSpeech(speechPatch));
    if (remoteAccessPatch !== undefined && merged.features !== undefined) {
      merged.features = {
        ...merged.features,
        remoteAccess: { ...this.current.features?.remoteAccess, ...remoteAccessPatch },
      };
    }
    if (peerCoordinationPatch !== undefined) {
      // COMPAT(peerCoordinationConfig): see SupportedMutableConfigPatch.peerCoordination.
      merged.features = { ...merged.features, peerCoordination: peerCoordinationPatch };
    }
    if (parsedPatch.skills?.selection !== undefined) {
      merged.skills = { selection: parsedPatch.skills.selection };
    }
    if (parsedPatch.plugins !== undefined) merged.plugins = parsedPatch.plugins;
    const next = MutableDaemonConfigSchema.parse(
      normalizeMetadataGeneration(
        omitMetadataGenerationProvidersFromConfig(
          omitProvidersFromConfig(
            merged.orchestration
              ? {
                  ...merged,
                  orchestration: omitOrchestrationProviders(merged.orchestration, removedProviders),
                }
              : merged,
            removedProviders,
          ),
          removedProviders,
        ),
      ),
    );

    const configChanged = !isEqualValue(this.current, next);

    // A replaced API key leaves the speech view unchanged, so a speech patch always persists.
    // Profiles held folded in memory may still be on disk with `featureValues`; saving them writes `options`.
    const profilesStaleOnDisk =
      patch.agentProfiles !== undefined &&
      !isEqualValue(patch.agentProfiles, this.lastKnownPersisted.daemon?.agentProfiles);
    if (
      !configChanged &&
      removedProviders.length === 0 &&
      speechPatch === undefined &&
      remoteAccessPatch === undefined &&
      !profilesStaleOnDisk
    ) {
      return null;
    }
    return { patch, removedProviders, next, configChanged };
  }

  private async applySupportedPatch(
    parsedPatch: SupportedMutableConfigPatch,
    workerPermissionOwner?: () => boolean,
  ): Promise<MutableDaemonConfig> {
    const prepared = this.preparePatch(parsedPatch, workerPermissionOwner);
    if (!prepared) return this.current;

    const { previous: persistedBeforePatch, knownNext } = this.persistConfig(
      prepared.patch,
      prepared.removedProviders,
    );
    try {
      this.commitPatch(prepared, knownNext);
    } catch (error) {
      savePersistedConfig(this.paseoHome, persistedBeforePatch, this.logger);
      throw error;
    }
    return this.current;
  }

  private readSpeech(
    persisted: PersistedConfig,
  ): Pick<MutableDaemonConfig, "features" | "envOverrides"> {
    if (!this.speechOwner) return {};
    return this.withHostFeatures(this.speechOwner.read(persisted), persisted);
  }

  /** Carries the host-owned `features` keys the speech owner does not know into the speech view. */
  private withHostFeatures(
    speech: Pick<MutableDaemonConfig, "features" | "envOverrides">,
    persisted: PersistedConfig,
  ): Pick<MutableDaemonConfig, "features" | "envOverrides"> {
    const remoteAccess = persisted.features?.remoteAccess;
    const peerCoordination = persisted.features?.peerCoordination;
    const withRemoteAccess =
      remoteAccess && speech.features
        ? { ...speech, features: { ...speech.features, remoteAccess } }
        : speech;
    // COMPAT(peerCoordinationConfig): report the persisted switch so clients and old hosts agree.
    return peerCoordination === undefined
      ? withRemoteAccess
      : {
          ...withRemoteAccess,
          features: { ...withRemoteAccess.features, peerCoordination },
        };
  }

  private readPatchedSpeech(
    speechPatch: SpeechSettingsPatch,
  ): Pick<MutableDaemonConfig, "features" | "envOverrides"> {
    if (!this.speechOwner) {
      throw new Error("Speech settings are unavailable for this daemon instance");
    }
    const patched = mergeSpeechSettingsPatch(this.lastKnownPersisted, speechPatch);
    return this.withHostFeatures(this.speechOwner.read(patched), patched);
  }

  private speechPersistedChanged(previous: PersistedConfig, next: PersistedConfig): boolean {
    return diffPaths(previous, next).some((path) =>
      SPEECH_PERSISTED_PATHS.some((owner) => pathBelongsTo(path, owner)),
    );
  }

  public attachListeners(listeners: ReturnType<typeof createDaemonListeners>) {
    this.listeners = listeners;
  }

  public attachPasswordOwner(owner: DaemonPasswordReloadOwner): void {
    this.passwordOwner = owner;
  }

  public persistAuthPasswordHash(hash: string | null): Promise<void> {
    return this.enqueue(async () => {
      const persisted = await loadPersistedConfigAsync(this.paseoHome, this.logger);
      const nextPersisted = applyAuthPasswordHashToPersisted(persisted, hash);
      const knownNext = applyAuthPasswordHashToPersisted(this.lastKnownPersisted, hash);
      await savePersistedConfigAsync(this.paseoHome, nextPersisted, this.logger);
      this.lastKnownPersisted = knownNext;
    });
  }

  public setTailscaleEnabled(
    enabled: boolean,
    localEndpoint: string | undefined,
    confirmed: boolean,
  ) {
    return this.enqueue(async () => {
      const listeners = this.listeners;
      if (!listeners) throw new Error("Tailscale is unavailable");
      const persisted = loadPersistedConfig(this.paseoHome, this.logger);
      const change = listeners.prepareTailscaleChange(
        persisted.daemon?.listen,
        enabled,
        localEndpoint,
        confirmed,
      );
      if (change.confirmationRequired) {
        return { confirmationRequired: true, ...listeners.status(localEndpoint) };
      }
      savePersistedConfig(
        this.paseoHome,
        {
          ...persisted,
          daemon: { ...persisted.daemon, listen: change.listen },
        },
        this.logger,
      );
      await change.apply();
      return { confirmationRequired: false, ...listeners.status(localEndpoint) };
    });
  }

  public reload(workerPermissionOwner?: () => boolean): Promise<DaemonConfigReloadResult> {
    return this.enqueue(() => this.reloadPersisted(workerPermissionOwner));
  }

  private async reloadPersisted(
    workerPermissionOwner?: () => boolean,
  ): Promise<DaemonConfigReloadResult> {
    if (!this.reloadSource) {
      throw new Error("Daemon config reload is unavailable for this daemon instance");
    }

    // Read and validate before moving any listener.
    const incoming = this.readReloadTarget(this.reloadSource);
    const assertOrchestrationOwner = (desired: MutableDaemonConfig) => {
      if (
        (desired.orchestration?.workerPermissionLevel ?? null) !==
          (this.current.orchestration?.workerPermissionLevel ?? null) &&
        !workerPermissionOwner?.()
      )
        throw new Error("Only the computer owner can reload orchestration permissions.");
    };
    assertOrchestrationOwner(incoming.desired);
    const listenChange = await this.listeners?.apply(
      incoming.resolved.listen ?? incoming.persisted.daemon?.listen,
    );
    // Nothing below waits, so a save made while the listeners moved is read here and kept.
    const { persisted, resolved, desired } = this.readReloadTarget(this.reloadSource);
    assertOrchestrationOwner(desired);
    const changedSinceLastApply = diffPaths(this.lastKnownPersisted, persisted);
    const overrideControlledPaths = compactOwnedPaths(
      changedSinceLastApply.filter((path) =>
        resolved.overrideControlledPaths.some((owner) => pathBelongsTo(path, owner)),
      ),
      resolved.overrideControlledPaths,
    );
    const appliedPaths: string[] = RELOADABLE_PATHS.filter((persistedPath) => {
      if (resolved.overrideControlledPaths.some((owner) => pathBelongsTo(persistedPath, owner))) {
        return false;
      }
      if (
        (ALIASED_TOOL_RELOAD_PATHS.has(persistedPath) ||
          RELAY_ADDRESS_RELOAD_PATHS.has(persistedPath)) &&
        !changedSinceLastApply.some((path) => pathBelongsTo(path, persistedPath))
      ) {
        return false;
      }
      const mutablePath = PERSISTED_TO_MUTABLE_PATH.get(persistedPath);
      return (
        mutablePath !== undefined &&
        !isEqualValue(
          getValueAtPath(this.current, mutablePath),
          getValueAtPath(desired, mutablePath),
        )
      );
    });
    if (listenChange?.applied) appliedPaths.push("daemon.listen");
    const passwordOverrideControlled = resolved.overrideControlledPaths.some((owner) =>
      pathBelongsTo("daemon.auth.password", owner),
    );
    const passwordChange =
      this.passwordOwner && !passwordOverrideControlled
        ? this.passwordOwner.reloadFromPersisted(persisted.daemon?.auth?.password)
        : null;
    if (passwordChange?.changed) appliedPaths.push("daemon.auth.password");
    const restartRequiredPaths = compactOwnedPaths(
      diffPaths(this.startupPersisted, persisted).filter((path) => {
        if (path === "daemon.listen" && listenChange) return false;
        if (this.passwordOwner && pathBelongsTo(path, "daemon.auth.password")) return false;
        if (path === "$schema" || path === "version") return false;
        for (const [id, entry] of this.startupPluginEntries) {
          if (pathBelongsTo(path, `plugins.${id}`) && isEqualValue(persisted.plugins?.[id], entry))
            return false;
        }
        // A persisted migration marker consumed during startup, not a runtime policy.
        if (pathBelongsTo(path, "agents.initialProviderChecksPending")) return false;
        if (RELOADABLE_PATHS.some((owner) => pathBelongsTo(path, owner))) return false;
        if (this.speechOwner && SPEECH_PERSISTED_PATHS.some((owner) => pathBelongsTo(path, owner)))
          return false;
        if (pathBelongsTo(path, "features.remoteAccess")) return false;
        // COMPAT(peerCoordinationConfig): the gate is read live from the store by Session and server_info.
        if (pathBelongsTo(path, "features.peerCoordination")) return false;
        return !resolved.overrideControlledPaths.some((owner) => pathBelongsTo(path, owner));
      }),
      [],
    );

    if (listenChange?.restartRequired) {
      restartRequiredPaths.push("daemon.listen");
      restartRequiredPaths.sort();
    }

    const removedProviders = Object.keys(this.current.providers).filter(
      (provider) => !(provider in desired.providers),
    );
    const speechChanged = this.speechPersistedChanged(this.lastKnownPersisted, persisted);
    this.applyReplacement(
      keepUnchangedRelayAddresses(desired, this.current, changedSinceLastApply),
      {
        removedProviders,
      },
    );
    this.lastKnownPersisted = persisted;
    if (speechChanged && this.speechOwner) {
      this.speechOwner.apply(persisted);
      appliedPaths.push(
        ...SPEECH_PERSISTED_PATHS.filter((owner) =>
          changedSinceLastApply.some((path) => pathBelongsTo(path, owner)),
        ),
      );
    }

    return {
      appliedPaths: [...appliedPaths].sort(),
      restartRequiredPaths,
      overrideControlledPaths,
    };
  }

  /**
   * Plugin entries the daemon saved itself while starting, and then started from. A reload that
   * finds one unchanged must not ask for a restart over it; one edited since still does.
   */
  recordStartupPluginEntries(pluginIds: readonly string[]): void {
    const saved = loadPersistedConfig(this.paseoHome, this.logger);
    for (const id of pluginIds) {
      const entry = saved.plugins?.[id];
      if (entry) this.startupPluginEntries.set(id, entry);
    }
  }

  private readReloadTarget(source: DaemonConfigReloadSource) {
    const persisted = loadPersistedConfig(this.paseoHome, this.logger);
    const resolved = source.resolve(persisted);
    // Plugin source changes require the plugin lifecycle operation or a daemon
    // restart. The global switch is independently reloadable.
    const desired = MutableDaemonConfigSchema.parse({
      ...foldConfigProfiles({
        config: resolved.mutable,
        providers: resolved.mutable.providers,
        source: "stored",
      }),
      plugins: this.current.plugins,
      ...readHostPreferences(persisted),
      ...readWorktreeRetention(persisted),
      // Resolve it the way the constructor does; leaving it out made every reload report the
      // default as a change and drop the live value.
      previewIdle: persisted.daemon?.previewIdle ?? { ...DEFAULT_PREVIEW_IDLE_SETTINGS },
      ...this.readSpeech(persisted),
    });
    return { persisted, resolved, desired };
  }

  private applyReplacement(
    next: MutableDaemonConfig,
    changeDetails: DaemonConfigChangeDetails,
  ): void {
    const changedFieldPaths = Array.from(this.fieldChangeHandlers.keys()).filter((path) => {
      return !isEqualValue(getValueAtPath(this.current, path), getValueAtPath(next, path));
    });
    if (isEqualValue(this.current, next) && changeDetails.removedProviders.length === 0) return;

    const previous = this.current;
    const appliedFieldChanges: AppliedFieldChange[] = [];
    const applyRollbacks: ConfigApplyRollback[] = [];
    this.current = next;
    try {
      for (const path of changedFieldPaths) {
        const handlers = this.fieldChangeHandlers.get(path);
        if (!handlers) {
          continue;
        }
        const value = getValueAtPath(next, path);
        const previousValue = getValueAtPath(previous, path);
        for (const handler of handlers) {
          appliedFieldChanges.push({ handler, previousValue });
          handler(value);
        }
      }
      for (const listener of this.applyListeners) {
        applyRollbacks.push(listener(next, previous, changeDetails));
      }
    } catch (error) {
      this.current = previous;
      const rollbackErrors: unknown[] = [];
      for (const rollback of applyRollbacks.toReversed()) {
        try {
          rollback();
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      for (const change of appliedFieldChanges.toReversed()) {
        try {
          change.handler(change.previousValue);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      if (rollbackErrors.length > 0) {
        const rollbackFailure = new Error(
          "Daemon config apply failed and one or more live owners could not roll back",
          { cause: error },
        );
        Object.assign(rollbackFailure, { rollbackErrors });
        throw rollbackFailure;
      }
      throw error;
    }

    for (const listener of this.changeListeners) {
      try {
        listener(next, changeDetails);
      } catch (error) {
        this.logger?.info({ error }, "Daemon config change notification failed");
      }
    }
  }

  public onFieldChange(path: string, handler: FieldChangeHandler): () => void {
    const handlers = this.fieldChangeHandlers.get(path) ?? new Set<FieldChangeHandler>();
    handlers.add(handler);
    this.fieldChangeHandlers.set(path, handlers);

    return () => {
      const currentHandlers = this.fieldChangeHandlers.get(path);
      if (!currentHandlers) {
        return;
      }
      currentHandlers.delete(handler);
      if (currentHandlers.size === 0) {
        this.fieldChangeHandlers.delete(path);
      }
    };
  }

  public onChange(listener: ConfigListener): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  public onApply(listener: ConfigApplyListener): () => void {
    // A live owner must either throw before changing its state or return a
    // rollback that restores the previous config. Notifications belong in
    // onChange so they run only after every live owner commits.
    this.applyListeners.add(listener);
    return () => {
      this.applyListeners.delete(listener);
    };
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutations.then(operation);
    this.mutations = result.catch(() => {});
    return result;
  }

  /**
   * Saves and applies a relay change as one queued step. `approve` sees the relay settings the host
   * would run with; when it returns false nothing changes and this resolves to false. Nothing below
   * waits, so no client can connect between the question and the change.
   */
  public updateRelay(
    change: RelaySettingsChange,
    approve: (next: NonNullable<MutableDaemonConfig["relay"]>) => boolean,
  ): Promise<boolean> {
    return this.enqueue(async () => {
      assertRelayChangeUnlocked(change, this.relayLocks);
      if (!this.reloadSource) {
        throw new Error("Relay settings are unavailable for this daemon instance");
      }
      const edit = (source: PersistedConfig): PersistedConfig => ({
        ...source,
        daemon: {
          ...source.daemon,
          relay: applyRelaySettingsChange(source.daemon?.relay ?? {}, change),
        },
      });
      const knownNext = edit(this.lastKnownPersisted);
      const resolved = this.reloadSource.resolve(knownNext).mutable.relay;
      // A setting this change leaves alone keeps what the host runs with.
      const relay = {
        ...this.current.relay,
        ...resolved,
        enabled: change.enabled ?? this.current.relay?.enabled ?? true,
      };
      if (!approve(relay)) return false;
      const next = MutableDaemonConfigSchema.parse({ ...this.current, relay });
      const persisted = loadPersistedConfig(this.paseoHome, this.logger);
      savePersistedConfig(this.paseoHome, edit(persisted), this.logger);
      try {
        this.applyReplacement(next, { removedProviders: [] });
      } catch (error) {
        savePersistedConfig(this.paseoHome, persisted, this.logger);
        throw error;
      }
      this.lastKnownPersisted = knownNext;
      return true;
    });
  }

  /** MCP Server settings stay out of the mutable config: its own RPCs own them. */
  public readMcpServer(): DaemonMcpServerConfig {
    return this.lastKnownPersisted.daemon?.mcpServer ?? {};
  }

  /**
   * Reads, changes, and saves the MCP Server settings as one queued step, so overlapping changes
   * each apply to the result of the one before. A `change` that throws saves nothing.
   */
  public updateMcpServer(
    change: (current: DaemonMcpServerConfig) => DaemonMcpServerConfig,
  ): Promise<void> {
    return this.enqueue(async () => {
      const persisted = await loadPersistedConfigAsync(this.paseoHome, this.logger);
      const config = change(persisted.daemon?.mcpServer ?? {});
      const withMcpServer = (source: PersistedConfig): PersistedConfig => ({
        ...source,
        daemon: { ...source.daemon, mcpServer: config },
      });
      await savePersistedConfigAsync(this.paseoHome, withMcpServer(persisted), this.logger);
      this.lastKnownPersisted = withMcpServer(this.lastKnownPersisted);
    });
  }

  public readServicePorts(): Promise<NonNullable<PersistedConfig["worktrees"]>["servicePorts"]> {
    return this.enqueue(
      async () => loadPersistedConfig(this.paseoHome, this.logger).worktrees?.servicePorts,
    );
  }

  /**
   * Reads, merges and writes the config file in one turn. A write that paused between them
   * could be overtaken by `patchSync` and replace it, or on Windows make its rename fail.
   */
  private persistConfig(
    patch: Omit<SupportedMutableConfigPatch, "removeProviders">,
    removeProviders: readonly string[],
  ): { previous: PersistedConfig; knownNext: PersistedConfig } {
    const persisted = loadPersistedConfig(this.paseoHome, this.logger);
    const merge = (source: PersistedConfig) =>
      mergeMutablePatchIntoPersistedConfig({
        persisted: source,
        patch,
        removeProviders,
        persistRelayEnabled: this.relayEnabledMutable,
        pluginsBeforePatch: this.current.plugins ?? {},
      });
    const nextPersisted = merge(persisted);
    const knownNext = merge(this.lastKnownPersisted);
    savePersistedConfig(this.paseoHome, nextPersisted, this.logger);
    return { previous: persisted, knownNext };
  }
}

interface PreparedPatch {
  patch: Omit<SupportedMutableConfigPatch, "removeProviders">;
  removedProviders: string[];
  next: MutableDaemonConfig;
  configChanged: boolean;
}

function applyAuthPasswordHashToPersisted(
  persisted: PersistedConfig,
  hash: string | null,
): PersistedConfig {
  const nextDaemon: NonNullable<PersistedConfig["daemon"]> = { ...persisted.daemon };
  if (hash !== null) {
    nextDaemon.auth = { ...nextDaemon.auth, password: hash };
  } else if (nextDaemon.auth) {
    const { password: _removed, ...restAuth } = nextDaemon.auth;
    if (Object.keys(restAuth).length > 0) {
      nextDaemon.auth = restAuth;
    } else {
      delete nextDaemon.auth;
    }
  }
  const { daemon: _prevDaemon, ...restPersisted } = persisted;
  return Object.keys(nextDaemon).length > 0
    ? { ...restPersisted, daemon: nextDaemon }
    : restPersisted;
}

function mergeMutablePatchIntoPersistedConfig(params: {
  persisted: PersistedConfig;
  patch: Omit<SupportedMutableConfigPatch, "removeProviders">;
  removeProviders: readonly string[];
  persistRelayEnabled: boolean;
  pluginsBeforePatch: PluginSources;
}): PersistedConfig {
  const { persisted, patch, removeProviders, persistRelayEnabled, pluginsBeforePatch } = params;
  const daemon = mergeMutableDaemonPatch(persisted.daemon, patch, persistRelayEnabled);
  const agents = mergeMutableAgentPatch(persisted.agents, patch, removeProviders);
  const worktrees = mergeWorktreeRetentionPatch(
    persisted.worktrees,
    pickWorktreeRetentionPatch(patch),
  );
  const speechMerged = patch.features
    ? mergeSpeechSettingsPatch(persisted, patch.features)
    : persisted;
  const withSpeech = patch.remoteAccess
    ? {
        ...speechMerged,
        features: {
          ...speechMerged.features,
          remoteAccess: { ...persisted.features?.remoteAccess, ...patch.remoteAccess },
        },
      }
    : speechMerged;
  const withPeer =
    patch.peerCoordination !== undefined
      ? {
          ...withSpeech,
          features: { ...withSpeech.features, peerCoordination: patch.peerCoordination },
        }
      : withSpeech;
  return {
    ...withPeer,
    ...(patch.pluginsEnabled !== undefined ? { pluginsEnabled: patch.pluginsEnabled } : {}),
    ...(patch.plugins !== undefined
      ? {
          plugins: applyChangedPluginEntries({
            persisted: persisted.plugins,
            before: pluginsBeforePatch,
            after: patch.plugins,
          }),
        }
      : {}),
    ...(daemon ? { daemon } : { daemon: undefined }),
    ...(agents ? { agents } : { agents: undefined }),
    ...(worktrees ? { worktrees } : {}),
  } as PersistedConfig;
}

type PluginSources = NonNullable<MutableDaemonConfig["plugins"]>;

// The daemon never reloads plugin entries from config.json, so its copy can be stale. Writing only
// the entries this patch changed keeps entries other writers put on disk until the next restart.
function applyChangedPluginEntries(params: {
  persisted: PersistedConfig["plugins"];
  before: PluginSources;
  after: PluginSources;
}): PluginSources {
  const { persisted, before, after } = params;
  const next: PluginSources = { ...persisted };
  for (const [pluginId, source] of Object.entries(after)) {
    if (!isEqualValue(before[pluginId], source)) next[pluginId] = source;
  }
  for (const pluginId of Object.keys(before)) {
    if (!(pluginId in after)) delete next[pluginId];
  }
  return next;
}

function mergeMutableAgentPatch(
  persistedAgents: PersistedConfig["agents"],
  patch: Omit<SupportedMutableConfigPatch, "removeProviders">,
  removeProviders: readonly string[],
): PersistedConfig["agents"] {
  if (
    patch.providers === undefined &&
    patch.metadataGeneration === undefined &&
    patch.skills === undefined &&
    patch.orchestration === undefined &&
    !hasRestartRecoveryPatch(patch) &&
    patch.idleRuntimeCleanup === undefined &&
    removeProviders.length === 0
  ) {
    return persistedAgents;
  }

  const next = { ...persistedAgents } as Record<string, unknown>;
  const persistedProviderOverrides = omitProvidersFromOverrides(
    persistedAgents?.providers as Record<string, ProviderOverride> | undefined,
    removeProviders,
  );
  const providerOverrides = applyMutableProviderConfigToOverrides(
    persistedProviderOverrides,
    patch.providers,
  );
  if (providerOverrides) next["providers"] = providerOverrides;
  else delete next["providers"];

  const nextMetadataGeneration = mergeMetadataGenerationPatch(
    persistedAgents?.metadataGeneration,
    patch.metadataGeneration,
    removeProviders,
  );
  if (nextMetadataGeneration) next["metadataGeneration"] = nextMetadataGeneration;
  else delete next["metadataGeneration"];

  if (patch.skills?.selection !== undefined) {
    next["skills"] = { selection: patch.skills.selection };
  }

  const orchestration = omitOrchestrationProviders(
    patch.orchestration
      ? { ...persistedAgents?.orchestration, ...patch.orchestration }
      : persistedAgents?.orchestration,
    removeProviders,
  );
  // Earlier releases refuse to start on a saved block without `enabled`, so always write it.
  if (orchestration) next["orchestration"] = { enabled: false, ...orchestration };

  Object.assign(next, restartRecoveryPatch(patch));
  if (patch.idleRuntimeCleanup !== undefined) {
    next["idleRuntimeCleanup"] = patch.idleRuntimeCleanup;
  }

  return Object.keys(next).length > 0 ? (next as PersistedConfig["agents"]) : undefined;
}

/** The default is saved as absent: hosts older than 0.2.9 cannot read the value. */
function omitDefaultReplyDelivery(daemon: { agentReplyDelivery?: string }): void {
  if (daemon.agentReplyDelivery === "always-steer") delete daemon.agentReplyDelivery;
}

function mergeMutableDaemonPatch(
  persistedDaemon: PersistedConfig["daemon"],
  patch: Omit<SupportedMutableConfigPatch, "removeProviders">,
  persistRelayEnabled: boolean,
): PersistedConfig["daemon"] {
  const next = { ...persistedDaemon } as NonNullable<PersistedConfig["daemon"]>;
  if (patch.displayName !== undefined) {
    next.displayName = patch.displayName;
  }
  if (persistRelayEnabled && patch.relay?.enabled !== undefined) {
    next.relay = { ...next.relay, enabled: patch.relay.enabled };
  }
  if (patch.relay?.requireProtectedSecurity !== undefined) {
    next.relay = { ...next.relay, requireProtectedSecurity: patch.relay.requireProtectedSecurity };
  }
  if (patch.mcp?.injectIntoAgents !== undefined) {
    next.mcp = { ...next.mcp, injectIntoAgents: patch.mcp.injectIntoAgents };
  }
  if (patch.mcp?.servers !== undefined) {
    // The patch carries the complete registry, so persist it as is and drop an empty one.
    next.mcp = { ...next.mcp };
    if (Object.keys(patch.mcp.servers).length > 0) next.mcp.servers = patch.mcp.servers;
    else delete next.mcp.servers;
  }
  mergeToolsDaemonPatch(next, patch);
  if (patch.usage) next.usage = patch.usage;
  if (patch.autoArchiveAfterMerge !== undefined) {
    next.autoArchiveAfterMerge = patch.autoArchiveAfterMerge;
  }
  if (patch.enableTerminalAgentHooks !== undefined) {
    next.enableTerminalAgentHooks = patch.enableTerminalAgentHooks;
  }
  Object.assign(next, pickHostPreferencePatch(patch));
  omitDefaultReplyDelivery(next);
  if (patch.appendSystemPrompt !== undefined) next.appendSystemPrompt = patch.appendSystemPrompt;
  if (patch.defaultSystemPrompt !== undefined) next.defaultSystemPrompt = patch.defaultSystemPrompt;
  if (patch.terminalProfiles !== undefined) next.terminalProfiles = patch.terminalProfiles;
  if (patch.agentProfiles !== undefined) next.agentProfiles = patch.agentProfiles;
  if (patch.previewIdle !== undefined) {
    next.previewIdle = {
      ...DEFAULT_PREVIEW_IDLE_SETTINGS,
      ...next.previewIdle,
      ...patch.previewIdle,
    };
  }
  if (patch.remoteDesktop !== undefined) {
    // Partial patches merge onto persisted state; parsing restores defaults
    // so the persisted section always stays a complete RemoteDesktopConfig.
    next.remoteDesktop = RemoteDesktopConfigSchema.parse({
      ...next.remoteDesktop,
      ...patch.remoteDesktop,
    });
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function mergeMetadataGenerationPatch(
  persisted: NonNullable<PersistedConfig["agents"]>["metadataGeneration"],
  patch: SupportedMutableConfigPatch["metadataGeneration"],
  removeProviders: readonly string[],
): NonNullable<PersistedConfig["agents"]>["metadataGeneration"] {
  if (patch === undefined && removeProviders.length === 0) {
    return persisted;
  }

  const next: NonNullable<NonNullable<PersistedConfig["agents"]>["metadataGeneration"]> = {
    ...persisted,
  };
  if (patch?.providers !== undefined) {
    next.providers = patch.providers;
  } else if (removeProviders.length > 0 && persisted?.providers) {
    const removed = new Set(removeProviders);
    next.providers = persisted.providers.filter((entry) => !removed.has(entry.provider));
  }

  if (patch?.instructions !== undefined) {
    const trimmed = patch.instructions.trim();
    if (trimmed.length > 0) {
      next.instructions = trimmed;
    } else {
      delete next.instructions;
    }
  }

  return Object.keys(next).length > 0 ? next : undefined;
}

function hasRestartRecoveryPatch(patch: SupportedMutableConfigPatch) {
  return (
    patch.keepAgentsThroughRestart !== undefined ||
    patch.resumeOnStartup !== undefined ||
    patch.resumePrompt !== undefined
  );
}

/** Cheap identity for the config file; `null` disables caching so a failed stat stays fresh. */
function persistedFileSignature(paseoHome: string): string | null {
  try {
    const stat = statSync(getConfigPath(paseoHome));
    return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return null;
  }
}
function restartRecoveryPatch(patch: SupportedMutableConfigPatch) {
  return {
    ...(patch.keepAgentsThroughRestart !== undefined
      ? { keepAgentsThroughRestart: patch.keepAgentsThroughRestart }
      : {}),
    ...(patch.resumeOnStartup !== undefined ? { resumeOnStartup: patch.resumeOnStartup } : {}),
    ...(patch.resumePrompt !== undefined ? { resumePrompt: patch.resumePrompt } : {}),
  };
}
