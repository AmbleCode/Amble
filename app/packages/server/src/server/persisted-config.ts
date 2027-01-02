// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isDeepStrictEqual } from "node:util";
import { McpServerRegistrySchema } from "@getpaseo/protocol/mcp-registry";
import { desktopDaemonListen } from "./desktop-daemon-listen.js";
import { readFile } from "node:fs/promises";
import { OwnerLanConfigSchema } from "@getpaseo/protocol/host-config";
import { RemoteDesktopConfigSchema } from "@getpaseo/protocol/host-settings";
import { PreviewIdleSettingsSchema } from "@getpaseo/protocol/preview-idle";
import { HostLimitPolicySchema } from "@getpaseo/protocol/limit-policy";
import { OrchestrationConfigPatchSchema } from "@getpaseo/protocol/orchestration-config";
import { PluginRegistriesSchema } from "@getpaseo/protocol/plugin-registry";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import {
  DEFAULT_DAEMON_LISTEN,
  getDaemonConfigPath,
  parseConfigText,
} from "./daemon-config-layout.js";

import { BUNDLED_FORMER_ACP_PROVIDERS } from "./agent/former-acp-providers.js";
import {
  AgentProviderRuntimeSettingsMapSchema,
  migrateProviderSettings,
  ProviderOverridesSchema,
} from "./agent/provider-launch-config.js";
import type { AgentProviderRuntimeSettingsMap } from "./agent/provider-launch-config.js";
import {
  ensurePrivateFile,
  ensurePrivateFileAsync,
  writePrivateFileAtomic,
  keepExistingFilePrivate,
  writePrivateFileAtomicSync,
} from "./private-files.js";
import { normalizeLyreWireProviderId } from "@getpaseo/protocol/lyre-wire-names";
import { ProviderOverrideSchema } from "@getpaseo/protocol/provider-config";
import { AGENT_PROVIDER_DEFINITIONS } from "@getpaseo/protocol/provider-manifest";
import {
  migrateManagedRemoteToolPolicy,
  migrateNativeRemoteToolPolicy,
} from "../features/models/remote-models/tool-policy/index.js";
import { AgentProfileSchema, AgentSkillSelectionSchema } from "@getpaseo/protocol/agent-profile";
import { DirectoryPluginSourceSchema, PluginIdSchema } from "@getpaseo/protocol/plugin-config";
import { TerminalProfileSchema } from "@getpaseo/protocol/terminal-profile";
import { DaemonPermissionSchema } from "@getpaseo/protocol/daemon-permissions";
import { PaseoServicePortAllocationSchema } from "@getpaseo/protocol/paseo-config-schema";

import { withFailClosedExtensions } from "./daemon-config-extensions.js";

// config.json rejects unknown keys so a typo fails at load. The shapes it shares with the
// protocol are wire schemas there, which ignore unknown keys, so tighten them here.
const ConfigServicePortAllocationSchema = PaseoServicePortAllocationSchema.strict();
const ConfigPluginSourceSchema = z.discriminatedUnion("source", [
  DirectoryPluginSourceSchema.strict(),
]);
const ConfigAgentSkillSelectionSchema = z.discriminatedUnion("mode", [
  AgentSkillSelectionSchema.options[0].strict(),
  AgentSkillSelectionSchema.options[1].strict(),
]);

export const LogLevelSchema = z.enum(["trace", "debug", "info", "warn", "error", "fatal"]);
export const LogFormatSchema = z.enum(["pretty", "json"]);

const LogConfigSchema = z
  .object({
    // Legacy global log settings (kept for backwards compatibility).
    level: LogLevelSchema.optional(),
    format: LogFormatSchema.optional(),

    console: z
      .object({
        level: LogLevelSchema.optional(),
        format: LogFormatSchema.optional(),
      })
      .strict()
      .optional(),

    file: z
      .object({
        level: LogLevelSchema.optional(),
        path: z.string().min(1).optional(),
        rotate: z
          .object({
            maxSize: z.string().min(1).optional(),
            maxFiles: z.number().int().positive().optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const LocalSpeechProviderSchema = z
  .object({
    modelsDir: z.string().min(1).optional(),
  })
  .strict();

const ProvidersSchema = z
  .object({
    local: LocalSpeechProviderSchema.optional(),
  })
  .strict();

const WorktreesConfigSchema = z
  .object({
    root: z.string().min(1).optional(),
    servicePorts: ConfigServicePortAllocationSchema.optional(),
    // ADR-0448, host-local. Absent means off / 15 / ask (see worktree-retention/settings.ts).
    autoCleanup: z.boolean().optional(),
    keepCount: z.number().int().positive().max(100_000).optional(),
  })
  .strict();

// Host-scoped, operator-run PaaS targets. The credential for each target lives in an owner-only
// file referenced by `id`; it is never part of this config block.
const DeploymentTargetRecordSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
    kind: z.enum(["dokploy"]),
    address: z.string().min(1).max(2048),
  })
  .strict();

const BcryptHashSchema = z.string().regex(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/, {
  message: "Expected a bcrypt hash",
});

const DaemonAuthSchema = z
  .object({
    password: BcryptHashSchema.optional(),
  })
  .strict();

const SpeechProviderIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(["openai", "local"]));

const SpeechModelSchema = z.string().min(1).optional();
const OpenAiConnectionFields = {
  apiKey: z.string().trim().min(1).optional(),
  baseUrl: z.string().trim().min(1).optional(),
};

export const SpeechSttConfigSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.literal("local"),
      model: SpeechModelSchema,
      language: z.string().trim().min(1).optional(),
    })
    .strict(),
  z
    .object({
      provider: z.literal("openai"),
      ...OpenAiConnectionFields,
      model: SpeechModelSchema,
      language: z.string().trim().min(1).optional(),
      confidenceThreshold: z.number().optional(),
    })
    .strict(),
]);

export const SpeechTtsConfigSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.literal("local"),
      model: SpeechModelSchema,
      speakerId: z.number().int().optional(),
      speed: z.number().optional(),
    })
    .strict(),
  z
    .object({
      provider: z.literal("openai"),
      ...OpenAiConnectionFields,
      model: SpeechModelSchema,
      voice: z.string().trim().min(1).optional(),
    })
    .strict(),
]);

const FeatureDictationSchema = z
  .object({
    enabled: z.boolean().optional(),
    stt: SpeechSttConfigSchema.optional(),
  })
  .strict();

const FeatureVoiceModeSchema = z
  .object({
    enabled: z.boolean().optional(),
    llm: z
      .object({
        provider: z.string().optional(),
        model: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    stt: SpeechSttConfigSchema.optional(),
    turnDetection: z
      .object({
        provider: SpeechProviderIdSchema.optional(),
      })
      .strict()
      .optional(),
    tts: SpeechTtsConfigSchema.optional(),
  })
  .strict();

const FeatureWebUiSchema = z
  .object({
    enabled: z.boolean().optional(),
    distDir: z.string().min(1).optional(),
  })
  .strict();

// Host-owned, default OFF. Never mutable from a paired client.
const FeatureLockedHostSchema = z
  .object({
    enabled: z.boolean().optional(),
    desktopEnabled: z.boolean().optional(),
  })
  .strict();

// Default OFF: absence, a missing block, or a non-true value all read as disabled.
// Never mutable from a paired client; PASEO_OWNER_OVERLAY is a test/dev override only.
const FeatureOwnerOverlaySchema = z
  .object({
    enabled: z.boolean().optional(),
  })
  .strict();

// COMPAT(botRunReflection): added 2026-11-05. Default OFF; absence reads as off. Values are not
// range-checked here so an out-of-range number can never make the whole config unreadable: the
// reflection service clamps (resolveConfig) and the owner RPC validates on write.
const ChordsRunReflectionSchema = z
  .object({
    enabled: z.boolean().optional(),
    minToolCalls: z.number().optional(),
    minDistinctTools: z.number().optional(),
    minDurationMs: z.number().optional(),
    maxPerBotPerDay: z.number().optional(),
    maxPerDayTotal: z.number().optional(),
    minGapBetweenBotMs: z.number().optional(),
  })
  .strict();

// ADR-0319: Bot working-file checkpoints. Default OFF; absence reads as off. Written only through
// the owner-only bot.bot-checkpoints RPC.
const BotCheckpointsSchema = z
  .object({
    enabled: z.boolean().optional(),
  })
  .strict();

// ADR-0319: deterministic Bot skill curator. Default OFF; pins survive turning the curator off.
const BotCuratorSchema = z
  .object({
    enabled: z.boolean().optional(),
    pins: z
      .array(
        z
          .object({
            skillName: z.string().min(1).max(100),
            projectId: z.string().max(150),
            scope: z.enum(["project", "user"]),
          })
          .strict(),
      )
      .max(200)
      .optional(),
  })
  .strict();

// Host-owned "disconnect from the web" control. Absence defaults ON; an explicit
// `false` disables the relay and off-LAN relay reachability. Never mutable from a
// paired client, so a device cannot switch the host back onto the web.
const FeatureWebAccessSchema = z
  .object({
    enabled: z.boolean().optional(),
  })
  .strict();

// Host-owned desktop-control permission for agents. Absent means OFF, unlike the
// web-access gate. Written only through the host-local owner route; the app
// allowlist is the containment for every app-scoped computer-use call.
const FeatureComputerUseSchema = z
  .object({
    enabled: z.boolean().optional(),
    appAllowlist: z.array(z.string()).optional(),
    // Owner switch for letting an agent target Amble itself. Absent means off.
    ambleControl: z
      .object({
        enabled: z.boolean().optional(),
        mode: z.enum(["ask", "allowed_apps"]).optional(),
        bots: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

// Host-owned "let agents control this computer through remote desktop" (ADR-0165). Absent means OFF.
// Written only through the host-local owner route.
const FeatureAgentRemoteDesktopSchema = z.object({ enabled: z.boolean().optional() }).strict();

const StructuredGenerationProviderConfigSchema = z
  .object({
    provider: z.string().min(1),
    model: z.string().min(1).optional(),
    thinkingOptionId: z.string().min(1).optional(),
  })
  .strict();

const AgentMetadataGenerationSchema = z
  .object({
    providers: z.array(StructuredGenerationProviderConfigSchema).optional(),
    instructions: z.string().optional(),
  })
  .strict();

const BUILTIN_PROVIDER_IDS = ["claude", "codex", "copilot", "opencode", "pi", "omp"] as const;

function isLegacyProviderEntry(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const command = (value as Record<string, unknown>).command;
  if (!command || typeof command !== "object" || Array.isArray(command)) {
    return false;
  }

  return typeof (command as Record<string, unknown>).mode === "string";
}

// COMPAT(lyreWireNames): a v0.1.11 profile marks its account or key with `lyre*` params
// (`lyreCliAccount`, `lyreDirectKey`, ...). The host reads the `amble*` spelling, so without this
// the saved accounts and keys stop being recognised after the rename. Remove after 2027-05-16.
const LEGACY_PARAM_KEY = /^lyre([A-Z])/;
function normalizeLegacyParams(entry: Record<string, unknown>): Record<string, unknown> {
  const params = entry.params;
  if (!params || typeof params !== "object" || Array.isArray(params)) return entry;
  const source = params as Record<string, unknown>;
  if (!Object.keys(source).some((key) => LEGACY_PARAM_KEY.test(key))) return entry;
  const renamed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    const next = key.replace(LEGACY_PARAM_KEY, "amble$1");
    // The current spelling wins when a profile somehow carries both.
    if (next !== key && Object.hasOwn(source, next)) continue;
    renamed[next] = value;
  }
  return { ...entry, params: renamed };
}

// COMPAT(lyreWireNames): map a legacy `extends` provider id to the current one.
function normalizeLegacyExtends(entry: unknown): unknown {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
  const withParams = normalizeLegacyParams(entry as Record<string, unknown>);
  const extendsValue = withParams.extends;
  if (typeof extendsValue !== "string") return withParams;
  const normalized = normalizeLyreWireProviderId(extendsValue);
  return normalized === extendsValue ? withParams : { ...withParams, extends: normalized };
}

function normalizeAgentProviders(value: unknown): unknown {
  if (!isConfigRecord(value)) return value;

  let rawProviders: Record<string, unknown> = { ...value };
  for (const { id: providerId, defaultCommand } of BUNDLED_FORMER_ACP_PROVIDERS) {
    const entry = configRecord(rawProviders[providerId]);
    if (entry?.extends !== "acp") continue;
    const { extends: _base, description: _description, command, ...overrides } = entry;
    const usesDefaultCommand =
      Array.isArray(command) &&
      command.length === defaultCommand.length &&
      command.every((arg, index) => arg === defaultCommand[index]);
    rawProviders[providerId] = {
      ...overrides,
      ...(command !== undefined && !usesDefaultCommand ? { command } : {}),
    };
  }

  rawProviders = Object.fromEntries(
    Object.entries(rawProviders).map(([legacyId, legacyEntry]) => {
      // COMPAT(lyreWireNames): a v0.1.11 config names `lyre-ai` / `lyre-routing` as the provider
      // id or in `extends`; read both spellings. Remove after 2027-05-16.
      const id = normalizeLyreWireProviderId(legacyId);
      const entry = normalizeLegacyExtends(legacyEntry);
      const parsed = ProviderOverrideSchema.safeParse(entry);
      return [
        id,
        parsed.success
          ? migrateManagedRemoteToolPolicy(id, migrateNativeRemoteToolPolicy(id, parsed.data))
          : entry,
      ];
    }),
  );
  const hasLegacyEntries = Object.values(rawProviders).some((entry) =>
    isLegacyProviderEntry(entry),
  );
  if (!hasLegacyEntries) {
    return rawProviders;
  }

  const legacyEntries: Record<string, unknown> = {};
  const normalizedEntries: Record<string, unknown> = {};

  for (const [providerId, providerValue] of Object.entries(rawProviders)) {
    if (isLegacyProviderEntry(providerValue)) {
      legacyEntries[providerId] = providerValue;
      continue;
    }
    normalizedEntries[providerId] = providerValue;
  }

  const parsedLegacyEntries = AgentProviderRuntimeSettingsMapSchema.safeParse(legacyEntries);
  if (!parsedLegacyEntries.success) {
    return rawProviders;
  }

  return {
    ...normalizedEntries,
    ...migrateProviderSettings(parsedLegacyEntries.data, [...BUILTIN_PROVIDER_IDS]),
  };
}

export const DaemonMcpServerAuthConfigSchema = z
  .object({
    bearerTokens: z
      .boolean()
      .optional()
      .describe(
        "Accept Bearer tokens created in Amble. Defaults to true. When this and oauth are both false, /mcp accepts requests without a token and grants them defaultPermissions.",
      ),
    oauth: z
      .boolean()
      .optional()
      .describe(
        "Accept OAuth 2.1 sign-ins, each approved by the owner from a connected device. Defaults to false.",
      ),
    defaultPermissions: z
      .array(DaemonPermissionSchema)
      .optional()
      .describe(
        "Permissions granted to every request while bearerTokens and oauth are both false.",
      ),
  })
  .strict();

export const DaemonMcpServerConfigSchema = z
  .object({
    enabled: z
      .boolean()
      .optional()
      .describe("Serve Amble tools to outside MCP clients at /mcp. Defaults to false."),
    tunnelProviderId: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .describe(
        "Tunnel provider that adds a public HTTPS URL for the MCP Server. Requires auth.bearerTokens or auth.oauth to stay true. null means none.",
      ),
    publicUrl: z
      .url()
      .nullable()
      .optional()
      .describe(
        "Your own URL for a reverse proxy or domain in front of the daemon. null means none.",
      ),
    auth: DaemonMcpServerAuthConfigSchema.optional().describe(
      "Authentication settings for the MCP Server.",
    ),
  })
  .strict();

export type DaemonMcpServerAuthConfig = z.infer<typeof DaemonMcpServerAuthConfigSchema>;
export type DaemonMcpServerConfig = z.infer<typeof DaemonMcpServerConfigSchema>;

export const PersistedConfigSchema = z
  .object({
    $schema: z.string().optional(),

    // v1 schema marker
    version: z.literal(1).optional(),

    // v1 config layout
    daemon: withFailClosedExtensions(
      z.object({
        listen: z.string().optional(),
        // User-chosen computer name; empty means "use the OS hostname".
        displayName: z.string().max(80).optional(),
        hostnames: z.union([z.literal(true), z.array(z.string())]).optional(),
        allowedHosts: z.union([z.literal(true), z.array(z.string())]).optional(),
        trustedProxies: z
          .union([z.literal(true), z.array(z.string())])
          .optional()
          .describe(
            'Express trusted proxy setting for X-Forwarded-* headers. Defaults to ["loopback"]. Use true only when the final trusted proxy overwrites client-supplied forwarded headers.',
          ),
        // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
        mcp: z
          .object({
            enabled: z.boolean().optional(),
            injectIntoAgents: z.boolean().optional(),
            // Host-wide MCP servers applied to every agent launch (Amble MCP registry).
            servers: McpServerRegistrySchema.optional(),
          })
          .passthrough()
          .optional(),
        tools: z
          .object({
            enabled: z.boolean().optional(),
            groups: z
              .object({
                orchestration: z.boolean().optional(),
                schedules: z.boolean().optional(),
                changeRequests: z.boolean().optional(),
                browser: z.boolean().optional(),
                bots: z.boolean().optional(),
                publishing: z.boolean().optional(),
                remoteDesktop: z.boolean().optional(),
                crossHost: z.boolean().optional(),
                genui: z.boolean().optional(),
                amble: z.boolean().optional(),
              })
              .strict()
              .optional(),
          })
          .strict()
          .optional(),
        usage: z.object({ enabled: z.boolean().optional() }).optional(),
        // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
        browserTools: z
          .object({
            enabled: z.boolean().optional(),
          })
          .passthrough()
          .optional(),
        git: z
          .object({
            maxProcessesPerSecond: z.number().int().positive().optional(),
            maxProcessConcurrency: z.number().int().positive().optional(),
          })
          .strict()
          .optional(),
        autoArchiveAfterMerge: z.boolean().optional(),
        ownerLan: OwnerLanConfigSchema.optional(),
        // COMPAT(botRunReflection): host-owned; written only by the owner-only
        // bot.run-reflection RPC, never by the paired-client config patch.
        chordsRunReflection: ChordsRunReflectionSchema.optional(),
        // COMPAT(botCheckpoints, botCurator, ADR-0319): host-owned, owner-RPC-only settings.
        botCheckpoints: BotCheckpointsSchema.optional(),
        botCurator: BotCuratorSchema.optional(),
        // Host-owned preview LAN selection. Absence adopts the owner-LAN connection.
        previewLan: z
          .discriminatedUnion("enabled", [
            z.object({ enabled: z.literal(false) }).strict(),
            z
              .object({
                enabled: z.literal(true),
                interfaceName: z.string().min(1).max(200),
                address: z.string().min(1).max(45),
                port: z.number().int().min(1).max(65535),
              })
              .strict(),
          ])
          .optional(),
        // Host-owned gate over the relay. Written only through the host-local
        // owner route, never the client-mutable daemon config.
        webAccess: FeatureWebAccessSchema.optional(),
        // Host-owned desktop-control permission. Written only through the
        // host-local owner route, never the client-mutable daemon config.
        computerUse: FeatureComputerUseSchema.optional(),
        agentRemoteDesktop: FeatureAgentRemoteDesktopSchema.optional(),
        enableTerminalAgentHooks: z.boolean().optional(),
        // Absent means on. Off runs terminals inside the daemon and closes them on every stop,
        // the behaviour before the detached terminal worker. Changed only at daemon start.
        terminalSurvival: z.boolean().optional(),
        // Chat performance preferences edited from Settings > Performance. Absent uses the
        // defaults in daemon-config-store's HOST_PREFERENCE_DEFAULTS.
        chordsBotsOnOwnComputer: z.boolean().optional(),
        appendSystemPrompt: z.string().optional(),
        defaultSystemPrompt: z.boolean().optional(),
        terminalProfiles: z.array(TerminalProfileSchema).optional(),
        agentProfiles: z.array(AgentProfileSchema).optional(),
        remoteDesktop: RemoteDesktopConfigSchema.optional(),
        previewIdle: PreviewIdleSettingsSchema.optional(),
        previewSimulatorControl: z.boolean().optional(),
        cors: z
          .object({
            allowedOrigins: z.array(z.string()).optional(),
          })
          .strict()
          .optional(),
        relay: z
          .object({
            enabled: z.boolean().optional(),
            requireProtectedSecurity: z
              .boolean()
              .optional()
              .describe(
                "Admit only relay clients that negotiate protected endpoint security (replay protection). Defaults to true; set to false to allow legacy relay clients.",
              ),
            endpoint: z.string().optional(),
            publicEndpoint: z.string().optional(),
            useTls: z.boolean().optional(),
            publicUseTls: z.boolean().optional(),
          })
          .strict()
          .optional(),
        serviceProxy: z
          .object({
            enabled: z.boolean().optional().describe("Whether the local service proxy listens."),
            listen: z.string().optional().describe("Address the service proxy listens on."),
            publicBaseUrl: z
              .url()
              .optional()
              .describe("Base URL under which proxied services are published."),
          })
          .strict()
          .optional()
          .describe("Local service proxy for workspace services."),
        // Absent means on (see daemon-config-store HOST_PREFERENCE_DEFAULTS).
        autoUpdateProviderClis: z.boolean().optional(),
        autoContextHandoff: z.boolean().optional(),
        autoArchiveFinishedSubagents: z.boolean().optional(),
        cleanUpAgentScratchFiles: z.boolean().optional(),
        // Absent means always-steer. How child and agent replies reach a working agent. The host
        // leaves "always-steer" out when saving, so an older host can still read the file.
        agentReplyDelivery: z.enum(["steer", "interrupt", "queue", "always-steer"]).optional(),
        chatArtifactRetentionDays: z.number().int().min(0).max(3650).optional(),
        loadOnlyVisibleChats: z.boolean().optional(),
        // COMPAT(botsBotsOnOwnComputer): absent means on; unreadable also counts as on.
        botsBotsOnOwnComputer: z.boolean().optional(),
        autoUnloadHiddenChats: z.boolean().optional(),
        hiddenChatUnloadGraceMinutes: z.number().int().min(1).max(1440).optional(),
        unloadChatsUnderMemoryPressure: z.boolean().optional(),
        idleChatUnloadAfterMinutes: z.number().int().min(0).max(1440).optional(),
        // Absent means off: Auto Restart is opt-in (ADR-0372).
        autoRestart: z.boolean().optional(),
        codeWarnings: z.boolean().optional(),
        // Absent means off: browser tool results are returned without the web page notice.
        labelPageText: z.boolean().optional(),
        // Absent means off: send finished and error pushes to every device at once.
        notifyActiveClientFirst: z.boolean().optional(),
        chatRecaps: z.boolean().optional(),
        autoCompactAtPercent: z.number().int().min(0).max(95).optional(),
        updateWhenIdle: z.boolean().optional(),
        // Absent or null means no cap: stop new turns after this much provider-reported cost
        // in the current calendar month. Unpriced replies do not count toward the cap.
        monthlyApiLimitUsd: z.number().min(0).max(1_000_000).nullable().optional(),
        maxRunningAgents: z.number().int().min(0).max(1000).optional(),
        // Absent means the default Amble worktrees root.
        worktreeDirectory: z.string().max(1024).optional(),
        // Absent means no choice: only chats with a switching list wait, after it is spent.
        whenUsageRunsOut: HostLimitPolicySchema.optional(),
        auth: DaemonAuthSchema.optional(),
        mcpServer: DaemonMcpServerConfigSchema.optional().describe(
          "MCP Server: Amble's tools over HTTP at /mcp for clients outside Amble.",
        ),
      }),
    )
      // Unknown settings from a newer host stay inert and lossless on downgrade, except keys
      // that could restrict access, which fail closed (daemon-config-extensions.ts).
      .transform(({ allowedHosts, ...daemon }) => {
        const hostnames = daemon.hostnames ?? allowedHosts;
        return hostnames === undefined ? daemon : { ...daemon, hostnames };
      })
      .optional(),

    app: z
      .object({
        baseUrl: z.string().optional(),
      })
      .strict()
      .optional(),

    providers: ProvidersSchema.optional(),
    // Host-scoped self-hosted deployment targets (address only; credential is a file).
    deploymentTargets: z.array(DeploymentTargetRecordSchema).max(20).optional(),
    pluginRegistries: PluginRegistriesSchema.optional(),
    pluginsEnabled: z.boolean().optional(),
    plugins: z.record(PluginIdSchema, ConfigPluginSourceSchema).optional(),
    worktrees: WorktreesConfigSchema.optional(),
    agents: z
      .object({
        providers: z.preprocess(normalizeAgentProviders, ProviderOverridesSchema).optional(),
        // Written only when creating a home; retired after noninteractive CLI checks.
        initialProviderChecksPending: z.boolean().optional(),
        idleRuntimeCleanup: z.boolean().optional(),
        keepAgentsThroughRestart: z.boolean().optional(),
        resumeOnStartup: z.boolean().optional(),
        resumePrompt: z.string().optional(),
        catalogRefreshTimeoutMs: z.number().int().positive().max(2_147_483_647).optional(),
        metadataGeneration: AgentMetadataGenerationSchema.optional(),
        skills: z
          .object({ selection: ConfigAgentSkillSelectionSchema.optional() })
          .strict()
          .optional(),
        // COMPAT(lyre-0.1.x-agents-config): the 0.1.x line saved this key. It is read and kept so a
        // home written by that line still starts; nothing in this build acts on it.
        removedProviders: z.array(z.string()).optional(),
        // Model orchestration choices. Passthrough keeps keys a newer release adds.
        orchestration: OrchestrationConfigPatchSchema.extend({ enabled: z.boolean() }).optional(),
      })
      .strict()
      .optional(),
    features: z
      .object({
        dictation: FeatureDictationSchema.optional(),
        voiceMode: FeatureVoiceModeSchema.optional(),
        webUi: FeatureWebUiSchema.optional(),
        peerCoordination: z.boolean().optional(),
        remoteAccess: z
          .object({
            shareApp: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
            publish: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
            desktop: z
              .object({
                enabled: z.boolean(),
                minimumRole: z.enum(["owner", "developer", "viewer"]),
              })
              .strict()
              .optional(),
            desktopControl: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
            models: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
            orchestration: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
            // COMPAT(fileTransfer): added 2026-10-27; absent means off.
            files: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
            wake: z
              .object({ enabled: z.boolean(), minimumRole: z.enum(["owner", "developer"]) })
              .strict()
              .optional(),
          })
          .strict()
          .optional(),
        // Default OFF. Host-owned opt-in for remote prompts while the OS is locked.
        lockedHost: FeatureLockedHostSchema.optional(),
        // Default OFF. Host-owned opt-in for the overlay reconnect listener.
        ownerOverlay: FeatureOwnerOverlaySchema.optional(),
      })
      .strict()
      .optional(),

    log: LogConfigSchema.optional(),
  })
  .strict();

type PersistedConfigSchemaOutput = z.infer<typeof PersistedConfigSchema>;

export type PersistedConfig = Omit<PersistedConfigSchemaOutput, "agents"> & {
  agents?: Omit<NonNullable<PersistedConfigSchemaOutput["agents"]>, "providers"> & {
    providers?: AgentProviderRuntimeSettingsMap;
  };
};

const DEFAULT_PERSISTED_CONFIG = PersistedConfigSchema.parse({
  version: 1,
  daemon: {
    listen: DEFAULT_DAEMON_LISTEN,
    cors: {
      allowedOrigins: ["https://app.amblecode.com", "https://app.lyrestudio.net"],
    },
    relay: {
      enabled: false,
    },
  },
  app: {
    baseUrl: "https://app.amblecode.com",
  },
}) as PersistedConfig;

interface LoggerLike {
  child(bindings: Record<string, unknown>): LoggerLike;
  info(...args: unknown[]): void;
  warn?(...args: unknown[]): void;
}

export function getConfigPath(paseoHome: string): string {
  return getDaemonConfigPath(paseoHome);
}

function getLogger(logger: LoggerLike | undefined): LoggerLike | undefined {
  return logger?.child({ module: "config" });
}

function isConfigRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function configRecord(value: unknown): Record<string, unknown> | undefined {
  return isConfigRecord(value) ? value : undefined;
}

// COMPAT(seededProviderDefaults): added in v0.2.5, remove after 2027-06-07.
// Earlier versions created a home with every unmanaged provider saved as `{ enabled: false }` and
// marked it `initialProviderChecksPending`. While such a home has none of them turned on, drop the
// seeded entries so providers are on. A home where one was turned on keeps its saved settings.
function releaseSeededProviderDefaults(parsed: unknown): unknown {
  const agents = isConfigRecord(parsed) ? configRecord(parsed.agents) : undefined;
  if (!isConfigRecord(parsed) || agents?.initialProviderChecksPending !== true) return parsed;
  const { initialProviderChecksPending: _pending, providers, ...rest } = agents;
  const saved = configRecord(providers);
  if (!saved) return { ...parsed, agents: { ...rest, ...(providers ? { providers } : {}) } };
  const unmanaged = new Set<string>(
    AGENT_PROVIDER_DEFINITIONS.filter((provider) => !provider.managed).map(({ id }) => id),
  );
  const chosen = Object.entries(saved).some(
    ([id, entry]) => unmanaged.has(id) && configRecord(entry)?.enabled !== false,
  );
  const kept = chosen
    ? saved
    : Object.fromEntries(
        Object.entries(saved).filter(
          ([id, entry]) => !(unmanaged.has(id) && isDeepStrictEqual(entry, { enabled: false })),
        ),
      );
  return { ...parsed, agents: { ...rest, providers: kept } };
}

// COMPAT(speechProviderConfig): added in v0.12.0, remove after 2027-04-26.
// Fold shared credentials once at the file boundary; consumers see only the strict
// per-site shape. Never include credential values in diagnostics.
function normalizeSpeechProviderConfig(parsed: unknown, logger?: LoggerLike): unknown {
  if (!isConfigRecord(parsed)) return parsed;
  const root = structuredClone(parsed);
  const providers = configRecord(root.providers);
  const legacy = configRecord(providers?.openai);
  const features = configRecord(root.features);
  const foldedKeys = new Set<string>();
  for (const [feature, kind] of [
    ["dictation", "stt"],
    ["voiceMode", "stt"],
    ["voiceMode", "tts"],
  ] as const) {
    const site = configRecord(configRecord(features?.[feature])?.[kind]);
    if (site) normalizeSpeechSite(site, kind, legacy, foldedKeys);
  }
  if (legacy) warnDiscardedSpeechKeys(legacy, foldedKeys, logger);
  if (providers) {
    delete providers.openai;
    const local = configRecord(providers.local);
    if (local) delete local.autoDownload;
  }
  return root;
}

function normalizeSpeechSite(
  site: Record<string, unknown>,
  kind: "stt" | "tts",
  legacy: Record<string, unknown> | undefined,
  foldedKeys: Set<string>,
) {
  site.provider =
    typeof site.provider === "string"
      ? site.provider.trim().toLowerCase()
      : (site.provider ?? "local");
  if (kind === "stt" && site.provider === "local") {
    delete site.confidenceThreshold;
  }
  if (kind === "tts") {
    if (site.provider === "local") delete site.voice;
    if (site.provider === "openai") {
      delete site.speakerId;
      delete site.speed;
    }
  }
  if (site.provider !== "openai" || !legacy) return;
  const endpoint = configRecord(legacy[kind]);
  for (const field of ["apiKey", "baseUrl"] as const) {
    if (site[field] !== undefined) continue;
    if (endpoint?.[field] !== undefined) {
      site[field] = endpoint[field];
      foldedKeys.add(`providers.openai.${kind}.${field}`);
    } else if (legacy[field] !== undefined) {
      site[field] = legacy[field];
      foldedKeys.add(`providers.openai.${field}`);
    }
  }
}

function warnDiscardedSpeechKeys(
  legacy: Record<string, unknown>,
  foldedKeys: Set<string>,
  logger?: LoggerLike,
) {
  const keys = [
    ["providers.openai.apiKey", legacy.apiKey],
    ...["stt", "tts"].map((kind) => [
      `providers.openai.${kind}.apiKey`,
      configRecord(legacy[kind])?.apiKey,
    ]),
  ] as const;
  for (const [keyPath, key] of keys) {
    if (key && typeof keyPath === "string" && !foldedKeys.has(keyPath)) {
      const message = `Dropped ${keyPath}: no use site in config.json selects OpenAI; re-enter it when selecting OpenAI.`;
      if (logger?.warn) logger.warn(message);
      else console.warn(message);
    }
  }
}

export function loadPersistedConfig(
  paseoHome: string,
  logger?: LoggerLike,
  initialization?: { desktopManaged: boolean },
): PersistedConfig {
  const log = getLogger(logger);
  const configPath = getConfigPath(paseoHome);

  if (!existsSync(configPath)) {
    try {
      const defaults = initialization?.desktopManaged
        ? {
            ...DEFAULT_PERSISTED_CONFIG,
            daemon: { ...DEFAULT_PERSISTED_CONFIG.daemon, listen: desktopDaemonListen(paseoHome) },
          }
        : DEFAULT_PERSISTED_CONFIG;
      // Saved provider keys live in this file.
      writePrivateFileAtomicSync(configPath, JSON.stringify(defaults, null, 2) + "\n", {
        keepPrivate: true,
      });
      log?.info(`Initialized config file at ${configPath}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`[Config] Failed to initialize ${configPath}: ${message}`, { cause: err });
    }
  }

  let raw: string;
  try {
    ensurePrivateFile(configPath);
    keepExistingFilePrivate(configPath);
    raw = readFileSync(configPath, "utf-8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`[Config] Failed to read ${configPath}: ${message}`, {
      cause: err,
    });
  }

  const config = parsePersistedConfigFile(configPath, raw, log);
  log?.info(`Loaded from ${configPath}`);
  return config;
}

/** Runtime config IO. Startup and offline CLI consumers retain their synchronous entry points. */
export async function loadPersistedConfigAsync(
  paseoHome: string,
  logger?: LoggerLike,
): Promise<PersistedConfig> {
  const log = getLogger(logger);
  const configPath = getConfigPath(paseoHome);
  let raw: string;
  await ensurePrivateFileAsync(configPath);
  try {
    raw = await readFile(configPath, "utf-8");
    keepExistingFilePrivate(configPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error(
        `[Config] Failed to read ${configPath}: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    try {
      raw = JSON.stringify(DEFAULT_PERSISTED_CONFIG, null, 2) + "\n";
      await writePrivateFileAtomic(configPath, raw, { keepPrivate: true });
      log?.info(`Initialized config file at ${configPath}`);
    } catch (initializationError) {
      throw new Error(
        `[Config] Failed to initialize ${configPath}: ${initializationError instanceof Error ? initializationError.message : String(initializationError)}`,
        { cause: initializationError },
      );
    }
  }
  const config = parsePersistedConfigFile(configPath, raw, log);
  log?.info(`Loaded from ${configPath}`);
  return config;
}

/** Observe the file without initializing a home, identity, or default configuration. */
export function readPersistedConfig(
  paseoHome: string,
  options: { defaultsIfMissing?: boolean } = {},
): PersistedConfig {
  const configPath = getConfigPath(paseoHome);
  let raw: string;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return options.defaultsIfMissing ? structuredClone(DEFAULT_PERSISTED_CONFIG) : {};
    throw error;
  }
  return parsePersistedConfigFile(configPath, raw);
}

export function parsePersistedConfigFile(
  configPath: string,
  raw: string,
  logger?: LoggerLike,
): PersistedConfig {
  let parsed: unknown;
  try {
    parsed = parseConfigText(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`[Config] Invalid JSON in ${configPath}: ${message}`, {
      cause: err,
    });
  }

  const result = PersistedConfigSchema.safeParse(
    releaseSeededProviderDefaults(normalizeSpeechProviderConfig(parsed, logger)),
  );
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`[Config] Invalid config in ${configPath}:\n${issues}`);
  }
  return result.data as PersistedConfig;
}

function configPathParts(field: string): string[] {
  const parts = field.split(".");
  let schema: z.ZodType = PersistedConfigSchema;
  for (const part of parts) {
    if (!part || ["__proto__", "prototype", "constructor"].includes(part)) {
      throw new Error(`Invalid configuration path: ${field}`);
    }
    while (
      schema instanceof z.ZodOptional ||
      schema instanceof z.ZodDefault ||
      schema instanceof z.ZodPipe
    )
      schema = (schema instanceof z.ZodPipe ? schema.in : schema.unwrap()) as z.ZodType;
    if (schema instanceof z.ZodUnion) {
      const variant = schema.options.find(
        (option) => option instanceof z.ZodObject && Object.hasOwn(option.shape, part),
      );
      if (variant instanceof z.ZodObject) schema = variant;
    }
    if (!(schema instanceof z.ZodObject) || !Object.hasOwn(schema.shape, part)) {
      throw new Error(
        `Unknown configuration path: ${field}. Replace its containing object with JSON for dynamic keys.`,
      );
    }
    schema = schema.shape[part];
  }
  return parts;
}

export function getPersistedConfigValue(config: PersistedConfig, field: string): unknown {
  return configPathParts(field).reduce<unknown>(
    (value, part) =>
      value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined,
    config,
  );
}

export function editPersistedConfig(
  paseoHome: string,
  field: string,
  edit: { value: unknown } | { unset: true },
): PersistedConfig {
  const parts = configPathParts(field);
  if (field === "daemon.auth" || field.startsWith("daemon.auth.")) {
    throw new Error("Use daemon set-password to change the daemon password.");
  }
  const config = readPersistedConfig(paseoHome, { defaultsIfMissing: true });
  let object = config as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) {
    object[part] ??= {};
    object = object[part] as Record<string, unknown>;
  }
  const key = parts.at(-1)!;
  if (field === "daemon") {
    const previousAuth = config.daemon?.auth;
    const nextAuth =
      "value" in edit && edit.value && typeof edit.value === "object"
        ? (edit.value as Record<string, unknown>).auth
        : undefined;
    if (JSON.stringify(previousAuth) !== JSON.stringify(nextAuth))
      throw new Error("Use daemon set-password to change the daemon password.");
  }
  if ("unset" in edit) delete object[key];
  else object[key] = edit.value;
  savePersistedConfig(paseoHome, config);
  return config;
}

export function savePersistedConfig(
  paseoHome: string,
  config: PersistedConfig,
  logger?: LoggerLike,
): void {
  const log = getLogger(logger);
  const configPath = getConfigPath(paseoHome);

  const data = serializePersistedConfig(config);

  try {
    writePrivateFileAtomicSync(configPath, data, { keepPrivate: true });
    log?.info(`Saved to ${configPath}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`[Config] Failed to write ${configPath}: ${message}`, {
      cause: err,
    });
  }
}

function serializePersistedConfig(config: PersistedConfig): string {
  const result = PersistedConfigSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`[Config] Invalid config to save:\n${issues}`);
  }

  // Off is the default, so it is left out: earlier releases refuse to start on this key.
  if (result.data.daemon?.maxRunningAgents === 0) delete result.data.daemon.maxRunningAgents;

  return JSON.stringify(result.data, null, 2) + "\n";
}

export async function savePersistedConfigAsync(
  paseoHome: string,
  config: PersistedConfig,
  logger?: LoggerLike,
): Promise<void> {
  const configPath = getConfigPath(paseoHome);
  const data = serializePersistedConfig(config);
  try {
    await writePrivateFileAtomic(configPath, data, { keepPrivate: true });
    getLogger(logger)?.info(`Saved to ${configPath}`);
  } catch (error) {
    throw new Error(
      `[Config] Failed to write ${configPath}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}
