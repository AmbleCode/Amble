// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { TimelineDelivery } from "./timeline-delivery.js";
export type { TimelineDelivery } from "./timeline-delivery.js";
import {
  AGENT_MODE_PERMISSION_TIERS,
  type AgentMetric,
  type AgentModePermissionTier,
  type AgentOptionControl,
  type AgentOptionSelectControl,
  type AgentOptionToggleControl,
  type AgentProviderNotice,
  type AgentTaskItem,
  type JsonValue,
  type McpToolIdentity,
  type ProviderOptions,
  type ProviderSwitchContextSummary,
  type ProviderSwitchTimelineItem,
  type ToolPolicy,
} from "@getpaseo/protocol/agent-types";
import type { AgentMessage } from "@getpaseo/protocol/agent-message";
import type {
  AgentAttachment,
  PromptTaskMode,
  ProviderInstallationInspection,
} from "@getpaseo/protocol/messages";
import type { AgentGoalModeChange } from "@getpaseo/protocol/agent-goal";
import type { ProviderInstanceSettingsSnapshot } from "@getpaseo/protocol/provider-config";
import type {
  ProviderCatalogRefreshMode,
  ProviderInspection,
  ProviderUpdateCheck,
  ProviderUpdateReport,
  ProviderUpdateResult,
} from "@getpaseo/plugin/server/provider";
import type { AmbleToolCatalog } from "./tools/types.js";

export { AGENT_MODE_PERMISSION_TIERS };
export type {
  AgentMetric,
  AgentModePermissionTier,
  AgentOptionControl,
  AgentOptionSelectControl,
  AgentOptionToggleControl,
  AgentProviderNotice,
  AgentTaskItem,
  McpToolIdentity,
  ProviderSwitchContextSummary,
  ProviderSwitchTimelineItem,
};

export type AgentProvider = string;

export interface AgentMetadata {
  [key: string]: unknown;
}

export interface McpToolFilter {
  include?: string[];
  exclude?: string[];
}

/**
 * Stdio-based MCP server (spawns a subprocess).
 */
export interface McpStdioServerConfig {
  type: "stdio";
  command: string;
  args?: string[];
  env?: Record<string, string>;
  /**
   * When true, all tools from this server are always included in the prompt
   * and never deferred behind tool search. Honored by the Claude provider.
   */
  alwaysLoad?: boolean;
  /** Optional tool-name globs; include keeps matching tools, exclude removes matching tools. */
  toolFilter?: McpToolFilter;
}

/**
 * HTTP-based MCP server.
 */
export interface McpHttpServerConfig {
  type: "http";
  url: string;
  headers?: Record<string, string>;
  /**
   * When true, all tools from this server are always included in the prompt
   * and never deferred behind tool search. Honored by the Claude provider.
   */
  alwaysLoad?: boolean;
  /** Optional tool-name globs; include keeps matching tools, exclude removes matching tools. */
  toolFilter?: McpToolFilter;
}

/**
 * SSE-based MCP server (Server-Sent Events over HTTP).
 */
export interface McpSseServerConfig {
  type: "sse";
  url: string;
  headers?: Record<string, string>;
  /**
   * When true, all tools from this server are always included in the prompt
   * and never deferred behind tool search. Honored by the Claude provider.
   */
  alwaysLoad?: boolean;
  /** Optional tool-name globs; include keeps matching tools, exclude removes matching tools. */
  toolFilter?: McpToolFilter;
}

/**
 * Canonical MCP server configuration.
 * Discriminated union by `type` field.
 * Each provider normalizes this to their expected format.
 */
export type McpServerConfig = McpStdioServerConfig | McpHttpServerConfig | McpSseServerConfig;

export interface AgentMode {
  id: string;
  label: string;
  description?: string;
  icon?: string;
  colorTier?: string;
  permissionTier?: AgentModePermissionTier;
  isUnattended?: boolean;
}

export type ProviderStatus = "ready" | "loading" | "error" | "unavailable";

export interface AgentModelDefinition {
  provider: AgentProvider;
  id: string;
  aliases?: string[];
  isSelectable?: boolean;
  label: string;
  description?: string;
  isDefault?: boolean;
  metadata?: AgentMetadata;
  contextWindowMaxTokens?: number;
  thinkingOptions?: AgentSelectOption[];
  defaultThinkingOptionId?: string;
  /** A previous-release model. Pickers fold it behind the current models; search still finds it. */
  legacy?: boolean;
}

export interface AgentSelectOption {
  id: string;
  label: string;
  description?: string;
  isDefault?: boolean;
  metadata?: AgentMetadata;
}

export function normalizeAgentModelDefinition(model: AgentModelDefinition): AgentModelDefinition {
  const defaultThinkingOptionId =
    model.defaultThinkingOptionId ?? model.thinkingOptions?.find((option) => option.isDefault)?.id;
  if (!defaultThinkingOptionId || defaultThinkingOptionId === model.defaultThinkingOptionId) {
    return model;
  }
  return { ...model, defaultThinkingOptionId };
}

export function filterSelectableAgentModels(
  models: AgentModelDefinition[] | undefined,
): AgentModelDefinition[] {
  return models?.filter((model) => model.isSelectable !== false) ?? [];
}

export interface ProviderSnapshotEntry {
  provider: AgentProvider;
  status: ProviderStatus;
  enabled: boolean;
  source?: "builtin" | "custom";
  error?: string;
  models?: AgentModelDefinition[];
  modes?: AgentMode[];
  fetchedAt?: string;
  /** Models and modes were saved by an earlier host run and are being refreshed. */
  stale?: boolean;
  label?: string;
  description?: string;
  iconSvg?: string;
  cliAccountSource?: import("@getpaseo/protocol/native-cli-accounts").NativeAccountProvider;
  cliAccountService?: string;
  cliAccountKey?: string;
  directKeySource?: string;
  remoteSourceServerId?: string;
  localEndpointKey?: string;
  /** The page that helps users set up and troubleshoot this provider. */
  docsUrl?: string;
  defaultModeId?: string | null;
  /**
   * The provider's own runtime is not present on this host, so no model picker
   * offers it while a setup surface keeps its recovery reachable. Mirrors
   * `ProviderSnapshotEntry.notInstalled` in the protocol contract.
   */
  notInstalled?: boolean;
  /** Entitlement-gated provider: false `enabled` means the subscription is absent. */
  managed?: boolean;
  /** The client chooses this provider when the user has no explicit preference. */
  preferredDefault?: boolean;
  /**
   * Whether this provider can run sessions against external MCP servers. Absent means
   * no snapshot has reported it yet, never "cannot use".
   */
  supportsMcpServers?: boolean;
  launchWrap?: boolean;
  /** User-picked model IDs, in display order. Pickers show these first and fold the rest. */
  shownModels?: string[];
  /** Settings schema, non-secret values and secret presence for provider instances. */
  instanceSettings?: ProviderInstanceSettingsSnapshot;
  /** A line to paste into a terminal on the host to sign this instance in. Holds no secret. */
  signInCommand?: string;
}

export interface AgentCreateConfigParent {
  provider: AgentProvider;
  modeId: string | null;
  isUnattended: boolean;
}

export interface ResolveAgentCreateConfigInput {
  provider: AgentProvider;
  requestedMode: string | undefined;
  providerOptions: ProviderOptions | undefined;
  parent: AgentCreateConfigParent | null;
  unattended: boolean;
  availableModes: AgentMode[] | undefined;
}

export interface ResolveAgentCreateConfigResult {
  modeId: string | undefined;
  providerOptions: ProviderOptions | undefined;
}

export interface AgentCreateConfigUnattendedInput {
  modeId: string | null;
  config: AgentSessionConfig;
  controls?: AgentOptionControl[];
  availableModes: AgentMode[];
}

export interface AgentCapabilityFlags {
  [capability: string]: boolean | undefined;
  supportsStreaming: boolean;
  supportsSessionPersistence: boolean;
  supportsSessionListing?: boolean;
  supportsDynamicModes: boolean;
  supportsMcpServers: boolean;
  /** Enforces Manager-only tools and ignores ambient tools, grants and execution modes on create/resume. */
  supportsManagerCoordinator?: boolean;
  /** When false, HTTP MCP servers (such as Amble's loopback endpoint) are not supported even if stdio MCP works. */
  supportsHttpMcpServers?: boolean;
  supportsNativePaseoTools?: boolean;
  /** When false, launch-only `pluginAppendSystemPrompt` instructions are ignored by this provider. */
  supportsAppendSystemPrompt?: boolean;
  supportsReasoningStream: boolean;
  supportsToolInvocations: boolean;
  supportsRewindConversation?: boolean;
  supportsRewindFiles?: boolean;
  supportsRewindBoth?: boolean;
}

export interface AgentPersistenceHandle {
  provider: AgentProvider;
  sessionId: string;
  /** Provider specific handle (Codex thread id, Claude resume token, etc). */
  nativeHandle?: string;
  metadata?: AgentMetadata;
}

export type AgentPromptContentBlock =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "image";
      data: string;
      mimeType: string;
    }
  | AgentAttachment;

export type AgentPromptInput = string | AgentPromptContentBlock[];

/** Host-owned capability for this attempt's validated images; never supplied on the wire. */
export interface AgentImageInputFiles {
  materialize(image: { data: string; mimeType: string }): { path: string };
  assertActive(): void;
  /** The host cannot make private files; the provider writes its own, as Paseo does. */
  readonly privateFilesUnavailable?: boolean;
  /** Host-private write/receipt lifecycle; an irreversible write is not acceptance. */
  finalWrite?: {
    write(turnId: string, write: () => void): void;
    acknowledge(): void;
    reject(): void;
    isDispatched(): boolean;
  };
}

export interface AgentRunOptions {
  /** Host-only sender restriction on applying saved routing entry settings. */
  routingEntryBlocked?: boolean | undefined;
  /** Trusted explicit full local-owner input; never a wire field or recovery substitute. */
  durableLocalOwner?: true;
  /** Host-only native operation, never a generated prompt or an account failover request. */
  /** Host-attributed notification routing only; stripped before provider dispatch. */
  notificationSource?: import("../../features/navigation/notifications/index.js").PromptNotificationSource;
  /** Host-only wakes report through a durable outbox; errors and required input still alert. */
  suppressRoutineCompletion?: boolean;
  /** Host-owned responsibility turns keep queued automatic input for later delivery. */
  deferSystemNotifications?: boolean;
  /** Host-only canonical native-start authority; stripped before provider dispatch. */
  initializationAdmission?: import("./agent-manager.js").AgentInitializationAdmission;
  /** Host-owned, current project consent. Missing means unchanged baseline execution. */
  harnessExperiment?: import("../../features/providers/harness-experiments/runtime/index.js").HarnessExperimentBinding;
  /** Foreground admission only; AgentManager resolves and strips this before provider dispatch. */
  resolveHarnessExperiment?: () => Promise<
    | import("../../features/providers/harness-experiments/runtime/index.js").HarnessExperimentBinding
    | undefined
  >;
  /** This turn's requested readable summary; never changes reasoning effort. */
  reasoningSummary?: "auto" | "none";
  /** Original Goal role/lifetime checks survive successor execution rebinding. */
  assertGoalOriginCurrent?: () => void;
  /** Host-owned Session authority factory; never crosses a provider or wire boundary. */
  goalAuthorityForAgent?: (agentId: string) => AgentRunOptions;
  /** Host-owned request source; automatic deliveries never acknowledge a user turn. */
  goalUserRequest?: boolean;
  /**
   * Host-owned: this turn answers a message a person sent from a client with Publish authority.
   * Absent for schedules, agents, notifications and every other automatic delivery.
   */
  personRequest?: boolean;
  /**
   * Host-owned: the owner of this computer sent this message from a local client. Lasts for one
   * turn and is never saved, so automatic, agent-sent and remote turns never carry it.
   */
  localOwnerRequest?: true;
  /**
   * Host-owned: this turn answers a person's own message that waited in a queue. It carries none
   * of `personRequest`'s publishing authority.
   */
  personMessage?: boolean;
  /**
   * Host-owned: the message was written by someone with this computer's owner authority. Only
   * such messages are read for rules learned from corrections.
   */
  ownerMessage?: boolean;
  /** Host-owned context successor activation; durable intent is paused until acceptance. */
  goalHandoffStart?: { goalId: string; revision: number };
  /** The existing handoff owner requests a summary, without goal execution guidance. */
  goalHandoffSummary?: boolean;
  /** Context owner captures Goal presence/generation before deferring an attempt. */
  goalHandoffSource?: { agentId: string; goalId?: string; revision?: number };
  /** Host-private goal generation; never a wire field or provider option. */
  managedGoalContinuation?: { goalId: string; revision: number };
  /** Host-only targeted worker follow-up; safe steering does not request nested delegation. */
  multitaskWorkerFollowup?: boolean;
  /** Host-stamped requesting principal for restart authorization; never a wire field. */
  restartPrincipalId?: string;
  /** The host's restart owner rechecks saved authority before continuing a task. */
  isRestartRecovery?: boolean;
  /** Current requesting session's execution-host grant, rechecked at remote model/tool boundaries. */
  assertRemoteExecutionAuthority?: () => Promise<void>;
  /** Host-stamped current caller for execution-host terminal authorization; never a wire field. */
  remoteExecutionActor?: { kind: "owner" };
  /** Host-only run metadata: file attachments a peer message carried; never forwarded to providers. */
  submittedAttachments?: readonly AgentAttachment[];
  /** Cancels pending image validation, not an independently running provider turn. */
  imageValidationSignal?: AbortSignal;
  /** Session/revocation lifetime for admitted image files, independent of socket attachment. */
  imageInputOwnershipSignal?: AbortSignal;
  /** Temporary input files only; conveys no consent, persistence or retry authority. */
  imageInputFiles?: AgentImageInputFiles;
  /** Host authorization recheck immediately before provider dispatch; never supplied by a client. */
  assertCanRun?: () => void;
  /** Host-only async admission fence immediately before the first provider turn. */
  assertAdmissionCurrent?: () => Promise<void>;
  outputSchema?: unknown;
  resumeFrom?: AgentPersistenceHandle;
  maxThinkingTokens?: number;
  clientMessageId?: string;
  /** Task intent the request was sent in, recorded on the submitted user message. */
  taskMode?: PromptTaskMode;
}

export interface AgentSteerOptions extends AgentRunOptions {
  /** Deny permissions that block this steer. An accepted steer must honor this contract. */
  clearPendingPermissions?: boolean;
}

// providerMessageId names the steered message in the provider's own history, when the provider
// mints one. Rewinding to the message needs it.
export type SteerResult =
  | { status: "accepted"; providerMessageId?: string }
  | { status: "unavailable" };

export interface SteerActiveTurnOptions extends AgentSteerOptions {
  expectedTurnId: string;
  /** A provider that answers `unavailable` may say why, for the log. Never message text. */
  onUnavailable?(reason: string): void;
}

export interface AgentUsage {
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  totalCostUsd?: number;
  contextWindowMaxTokens?: number;
  contextWindowUsedTokens?: number;
  /** Epoch seconds until which the prompt cache holds the chat's prompt (0: cold). */
  promptCacheWarmUntil?: number;
}

export const TOOL_CALL_ICON_NAMES = [
  "wrench",
  "square_terminal",
  "eye",
  "pencil",
  "search",
  "bot",
  "sparkles",
  "brain",
  "mic_vocal",
] as const;

export type ToolCallIconName = (typeof TOOL_CALL_ICON_NAMES)[number];

export type ToolCallDetail =
  | {
      type: "shell";
      command: string;
      cwd?: string;
      output?: string;
      exitCode?: number | null;
    }
  | {
      type: "read";
      filePath: string;
      content?: string;
      offset?: number;
      limit?: number;
    }
  | {
      type: "edit";
      filePath: string;
      oldString?: string;
      newString?: string;
      unifiedDiff?: string;
    }
  | {
      type: "write";
      filePath: string;
      content?: string;
    }
  | {
      type: "search";
      query: string;
      toolName?: "search" | "grep" | "glob" | "web_search";
      content?: string;
      filePaths?: string[];
      webResults?: Array<{
        title: string;
        url: string;
      }>;
      annotations?: string[];
      numFiles?: number;
      numMatches?: number;
      durationMs?: number;
      durationSeconds?: number;
      truncated?: boolean;
      mode?: "content" | "files_with_matches" | "count";
    }
  | {
      type: "fetch";
      url: string;
      prompt?: string;
      result?: string;
      code?: number;
      codeText?: string;
      bytes?: number;
      durationMs?: number;
    }
  | {
      type: "worktree_setup";
      worktreePath: string;
      branchName: string;
      log: string;
      commands: Array<{
        index: number;
        command: string;
        cwd: string;
        log: string;
        status: "running" | "completed" | "failed";
        exitCode: number | null;
        durationMs?: number;
      }>;
      preparationLog?: string;
      truncated?: boolean;
    }
  | {
      type: "sub_agent";
      subAgentType?: string;
      description?: string;
      childSessionId?: string;
      // COMPAT(subagent-log): added in v0.14.1, remove after 2027-04-30. Apps before v0.14.1
      // require `log`; every producer sends it empty and carries the same tag. Optional here because
      // protocol timeline items, where `log` is optional, flow into this type.
      log?: string;
      actions?: Array<{
        index: number;
        toolName: string;
        summary?: string;
      }>;
    }
  | {
      type: "plain_text";
      label?: string;
      text?: string;
      icon?: ToolCallIconName;
    }
  | {
      type: "plan";
      text: string;
    }
  | {
      type: "unknown";
      input: unknown;
      output: unknown;
    };

interface ToolCallBase {
  [key: string]: unknown;
  type: "tool_call";
  callId: string;
  name: string;
  mcp?: McpToolIdentity;
  detail: ToolCallDetail;
  metadata?: Record<string, unknown>;
  /** Set when the row is a delivered agent message rather than a provider tool call. */
  agentMessage?: AgentMessage;
}

type ToolCallRunningTimelineItem = ToolCallBase & {
  status: "running";
  error: null;
};

type ToolCallCompletedTimelineItem = ToolCallBase & {
  status: "completed";
  error: null;
};

type ToolCallFailedTimelineItem = ToolCallBase & {
  status: "failed";
  error: unknown;
};

type ToolCallCanceledTimelineItem = ToolCallBase & {
  status: "canceled";
  error: null;
};

export type ToolCallTimelineItem =
  | ToolCallRunningTimelineItem
  | ToolCallCompletedTimelineItem
  | ToolCallFailedTimelineItem
  | ToolCallCanceledTimelineItem;

export interface CompactionTimelineItem {
  [key: string]: unknown;
  type: "compaction";
  status: "loading" | "completed";
  trigger?: "auto" | "manual";
  preTokens?: number;
}

export interface PluginTimelineItem {
  type: "plugin";
  id: string;
  pluginId: string;
  kind: string;
  version: number;
  data: JsonValue;
}

export type AgentTimelineItem =
  | {
      type: "user_message";
      text: string;
      messageId?: string;
      clientMessageId?: string;
      /** Host-validated image bytes retained so every authorized client can render the turn. */
      images?: Array<{
        data: string;
        mimeType: string;
        id?: string;
        fileName?: string;
        size?: number;
        path?: string;
      }>;
      attachments?: AgentAttachment[];
      removedAttachmentCount?: number;
      /** Task intent the request was sent in; a host that receives none treats it as Agent. */
      taskMode?: PromptTaskMode;
    }
  | { type: "assistant_message"; text: string; messageId?: string }
  | { type: "reasoning"; text: string }
  | ToolCallTimelineItem
  | { type: "todo"; items: AgentTaskItem[] }
  | { type: "error"; message: string }
  | {
      type: "notification";
      level: "info" | "warning" | "error";
      message: string;
      /** A matter the person can ask not to hear about again. */
      nudgeId?: string;
    }
  | CompactionTimelineItem
  | PluginTimelineItem
  | ProviderSwitchTimelineItem;

// The daemon uses this outcome for schedules. It stays out of serialized agent events.
export const turnStoppedEarly = Symbol("turnStoppedEarly");

/** Only streamHistory supplies this evidence. It never belongs to a stored timeline row. */
export interface HistoryReply {
  messageId: string;
  status: "completed" | "unsuccessful" | "non_final";
}

export type AgentStreamEvent =
  | { type: "thread_started"; sessionId: string; provider: AgentProvider }
  | { type: "turn_started"; provider: AgentProvider; turnId?: string }
  | {
      type: "turn_completed";
      [turnStoppedEarly]?: true;
      provider: AgentProvider;
      usage?: AgentUsage;
      turnId?: string;
      /** Shown on the completed turn's footer. */
      metrics?: AgentMetric[];
      /** True when a claimed replacement or ready queued follow-up is starting next. */
      nextTurnPending?: boolean;
    }
  | { type: "usage_updated"; provider: AgentProvider; usage: AgentUsage; turnId?: string }
  | { type: "task_usage_delta"; provider: AgentProvider; usage: AgentUsage; turnId: string }
  /** Full replacement of the metrics shown for the session. An empty list clears them. */
  | { type: "session_metrics_updated"; provider: AgentProvider; metrics: AgentMetric[] }
  | {
      type: "mode_changed";
      provider: AgentProvider;
      currentModeId: string | null;
      availableModes: AgentMode[];
    }
  | { type: "model_changed"; provider: AgentProvider; runtimeInfo: AgentRuntimeInfo }
  | {
      type: "thinking_option_changed";
      provider: AgentProvider;
      thinkingOptionId: string | null;
    }
  /**
   * The provider changed options on its own: after `createSession`/`resumeSession` or
   * `applyOptions` it ended up different from what it was given, or later it changed a setting
   * itself. The daemon stores the patch and forwards it; it does not undo it. `null` removes the
   * agent's own value. Only for changes that happen on the provider's own initiative: the result
   * of opening goes in `openOptionsPatch` and the result of `applyOptions` is its return value.
   */
  | { type: "options_changed"; provider: AgentProvider; patch: Record<string, unknown> }
  | {
      type: "turn_failed";
      provider: AgentProvider;
      error: string;
      code?: string;
      diagnostic?: string;
      turnId?: string;
      /** A structured limit the provider reported, preferred over parsing `error` text. */
      limit?: ProviderLimitSignal;
    }
  | {
      type: "turn_canceled";
      provider: AgentProvider;
      reason: string;
      turnId?: string;
      nextTurnPending?: boolean;
    }
  | {
      type: "timeline";
      item: AgentTimelineItem;
      historyReply?: HistoryReply;
      provider: AgentProvider;
      turnId?: string;
      timestamp?: string;
      turnMetrics?: AgentMetric[];
    }
  | {
      type: "permission_requested";
      provider: AgentProvider;
      request: AgentPermissionRequest;
      turnId?: string;
    }
  | {
      type: "permission_resolved";
      provider: AgentProvider;
      requestId: string;
      resolution: AgentPermissionResponse;
      turnId?: string;
    }
  | {
      type: "attention_required";
      provider: AgentProvider;
      reason: "finished" | "error" | "permission";
      timestamp: string;
    }
  | {
      type: "provider_subagent";
      provider: AgentProvider;
      event: import("./provider-subagents/store.js").ProviderSubagentInputEvent;
    }
  | {
      /** Full replacement of the agent's live background work (shells, monitors…). */
      type: "background_work";
      provider: AgentProvider;
      items: import("./background-work/index.js").AgentBackgroundWorkInput[] | null;
    }
  | {
      /**
       * A shell command finished without a tool call of its own in the timeline. The daemon uses
       * it to refresh workspace state, as it does for a completed shell tool call.
       */
      type: "command_finished";
      provider: AgentProvider;
      command: string;
    }
  | {
      /**
       * Account usage the provider saw while working. The daemon merges it into the cached report
       * of the account the agent runs under; it never reaches the timeline.
       */
      type: "usage_observed";
      provider: AgentProvider;
      /** The usage source whose report the windows belong to. */
      sourceId: string;
      windows: import("@getpaseo/plugin/server/usage").UsageWindow[];
      balances?: import("@getpaseo/plugin/server/usage").UsageBalance[];
      planLabel?: string;
    }
  | {
      /**
       * The session handled its process's output up to a position. The daemon calls `save` once
       * everything the session emitted before this is recorded; it never leaves the daemon.
       */
      type: "process_output_handled";
      provider: AgentProvider;
      save: () => void;
    };

export type TurnTerminalEvent = Extract<
  AgentStreamEvent,
  { type: "turn_completed" | "turn_canceled" | "turn_failed" }
>;

export function getAgentStreamEventTurnId(event: AgentStreamEvent): string | undefined {
  return "turnId" in event ? event.turnId : undefined;
}

export type AgentPermissionRequestKind = "tool" | "plan" | "question" | "mode" | "other";

export type AgentPermissionUpdate = AgentMetadata;

export interface AgentPermissionAction {
  id: string;
  label: string;
  behavior: "allow" | "deny";
  variant?: "primary" | "secondary" | "danger";
  intent?: "implement" | "implement_resume" | "dismiss";
}

export interface AgentPermissionRequest {
  id: string;
  provider: AgentProvider;
  name: string;
  mcp?: McpToolIdentity;
  kind: AgentPermissionRequestKind;
  title?: string;
  description?: string;
  input?: AgentMetadata;
  detail?: ToolCallDetail;
  suggestions?: AgentPermissionUpdate[];
  actions?: AgentPermissionAction[];
  metadata?: AgentMetadata;
}

export type AgentPermissionResponse =
  | {
      behavior: "allow";
      selectedActionId?: string;
      updatedInput?: AgentMetadata;
      updatedPermissions?: AgentPermissionUpdate[];
    }
  | {
      behavior: "deny";
      selectedActionId?: string;
      message?: string;
      interrupt?: boolean;
    };

/** A requested turn was canceled before the provider accepted it. */
export class AgentTurnStartCanceledError extends Error {
  constructor() {
    super("Turn was canceled before starting");
    this.name = "AgentTurnStartCanceledError";
  }
}

export interface AgentRunResult {
  sessionId: string;
  finalText: string;
  usage?: AgentUsage;
  timeline: AgentTimelineItem[];
  canceled?: boolean;
  stoppedEarly?: true;
}

export interface AgentRuntimeInfo {
  provider: AgentProvider;
  sessionId: string | null;
  model?: string | null;
  thinkingOptionId?: string | null;
  modeId?: string | null;
  extra?: AgentMetadata;
}

export type AgentSlashCommandKind = "command" | "skill";

/**
 * Represents a slash command available in an agent session.
 * Commands are executed by sending them as prompts with / prefix.
 */
export interface AgentSlashCommand {
  name: string;
  description: string;
  argumentHint: string;
  kind?: AgentSlashCommandKind;
}

export interface ListImportableSessionsOptions {
  /** Aborts provider work when the caller stops waiting for a listing. */
  signal?: AbortSignal;
  providerOptions?: ProviderOptions;
  /** Provider-wide automatic intake grows past the ordinary recent/search window. */
  scanAll?: boolean;
  limit?: number;
  /** Optional case-insensitive descriptor search text. */
  query?: string;
  /**
   * Maximum number of cheap persisted-session candidates to inspect before
   * applying the result limit. Providers must cap this at 500.
   */
  scanLimit?: number;
  /**
   * Optional cwd hint. Providers that can cheaply pre-filter importable
   * sessions by working directory should do so before doing expensive work.
   */
  cwd?: string;
}

export interface ImportableProviderSession {
  providerHandleId: string;
  cwd: string;
  title: string | null;
  firstPromptPreview: string | null;
  lastPromptPreview: string | null;
  lastActivityAt: Date;
}

export interface ImportProviderSessionInput {
  providerHandleId: string;
  cwd: string;
}

export interface ImportProviderSessionContext {
  config: AgentSessionConfig;
  storedConfig: AgentSessionConfig;
  launchContext?: AgentLaunchContext;
}

export interface ImportedTimelineEntry {
  item: AgentTimelineItem;
  timestamp?: string;
  /** Set on the last entry of a turn the provider reported stats for. */
  turnMetrics?: AgentMetric[];
}

export interface ImportedProviderSession {
  session: AgentSession;
  config: AgentSessionConfig;
  persistence: AgentPersistenceHandle;
  timeline: ImportedTimelineEntry[];
  sessionMetrics?: AgentMetric[];
  providerSubagentEvents?: Extract<AgentStreamEvent, { type: "provider_subagent" }>[];
}

/**
 * What a conversation rewind removed from the provider session. `at_target`: the target prompt and
 * everything after it. `after`: the provider kept history through the prompt `retainedMessageId`
 * only (null: it kept nothing), which can cut earlier than the target.
 */
export type ConversationRewindCut =
  | { kind: "at_target" }
  | { kind: "after"; retainedMessageId: string | null };

/**
 * How a conversation rewind the provider finished ended: a cut, or `unreported` when the provider
 * finished without saying what it removed. Amble then judges it from the prompts a resumed
 * session's `streamHistory` replays.
 */
export type ConversationRewindResult = ConversationRewindCut | { kind: "unreported" };

/** The provider conversation is known to be unchanged; the rewind can be abandoned. */
export class RewindNotAppliedError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "RewindNotAppliedError";
  }

  /** Marks a failure that happened before the provider conversation could change. */
  static from(error: unknown): RewindNotAppliedError {
    if (error instanceof RewindNotAppliedError) return error;
    return new RewindNotAppliedError(error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  }
}

/**
 * The provider applied the rewind with a known cut, then failed while refreshing its local
 * session state. Amble commits the confirmed cut and lets Reload reopen the session.
 */
export class RewindAppliedError extends Error {
  constructor(
    readonly cut: ConversationRewindCut,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "RewindAppliedError";
  }

  static from(cut: ConversationRewindCut, error: unknown): RewindAppliedError {
    if (error instanceof RewindAppliedError) return error;
    return new RewindAppliedError(cut, error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  }
}

export interface AgentSessionConfig {
  provider: AgentProvider;
  cwd: string;
  /** Tool-free, ephemeral remote-model inference; provider adapters must enforce isolation. */
  remoteInference?: boolean;
  /** Host-owned Manager coordinator role; never accepted from a client. */
  managerCoordinator?: boolean;
  /** Host-owned Manager context identity; never accepted from a client. */
  managerContextKey?: string;
  /**
   * Provider-agnostic system/developer instruction string.
   * Mapped by each provider to its native instruction field.
   */
  systemPrompt?: string;
  /** Host-private bounded Fork context for same-chat account replacement. */
  accountForkContext?: string;
  /**
   * Daemon-level instructions appended at runtime. This is deliberately not
   * persisted into agent config so daemon setting changes apply cleanly.
   */
  daemonAppendSystemPrompt?: string;
  /** Plugin instructions for this launch; never persisted. */
  pluginAppendSystemPrompt?: string[];
  modeId?: string;
  model?: string;
  thinkingOptionId?: string;
  title?: string | null;
  providerOptions?: ProviderOptions;
  toolPolicy?: ToolPolicy;
  mcpServers?: Record<string, McpServerConfig>;
  /**
   * Internal agents are hidden from listings and don't trigger notifications.
   * They are used for ephemeral system tasks like commit/PR generation.
   */
  internal?: boolean;
}

/** Host-private native context history; omitted from every public agent payload. */
export interface AgentManagerContext {
  key: string;
  state: "preparing" | "ready";
  ordinary: AgentPersistenceHandle | null;
  predecessors: AgentPersistenceHandle[];
}

export interface AgentLaunchContext {
  /** Host-owned startup/cleanup authority; never accept from profiles or persist. */
  startupCleanup?: import("./startup-cleanup/index.js").StartupCleanupLaunch;
  /**
   * Host-built, runtime-only. Amble-owned file tools call it with a requested path before a write and
   * it throws when this agent may not write there. Never persisted, never accepted from a client or profile.
   */
  guardWorkspaceWrite?: (targetPath: string) => Promise<void>;
  /** Host-validated, runtime-only workspace identity for execution-host tools. */
  workspaceId?: string;
  /**
   * Host-built, runtime-only. Lets this agent list its host tools while its native session is
   * still opening; the returned call ends that window.
   */
  openToolDiscovery?: () => () => void;
  /** Host-stamped creator identity; never recovered from a client-supplied handle. */
  owner?: import("./agent-owner.js").AgentOwner;
  /** Host-derived, runtime-only native MCP policy. Never persist or accept from a profile. */
  mcpIsolation?: "amble-only";
  /** Host-private reviewed Slack profile, never accepted from persisted configuration. */
  botSlackTools?: true;
  /** Launch-only instructions contributed by plugins. */
  appendSystemPrompt?: string[];
  /** Launch-only plugin MCP servers and their owners; never persisted. */
  mcpServers?: Record<string, McpServerConfig>;
  mcpServerOwners?: Record<string, string>;
  agentId?: string;
  env?: Record<string, string>;
  /** Spawn the harness as `[...wrap, command, ...args]`. Selected by a plugin hook; never persisted. */
  wrap?: readonly [string, ...string[]];
  /**
   * Runtime-only permission for project-controlled Pi resources. This must be
   * derived from the owning workspace, never persisted in AgentSessionConfig.
   */
  approveProjectResources?: boolean;
  /**
   * Runtime-only internal Amble tools. This must never be persisted into
   * AgentSessionConfig; providers may adapt it to their native tool surface.
   */
  paseoTools?: AmbleToolCatalog;
  /** True while Amble voice mode is active for this session launch (never persisted). */
  voiceToolsEnabled?: boolean;
  /**
   * Runs the provider process so that it survives a daemon crash, or takes over the one an
   * earlier daemon left running. Absent where processes cannot survive, and for agents that must
   * leave nothing behind.
   */
  processHost?: import("./agent-process/agent-process-host.js").AgentProcessHost;
}

export interface AgentCreateSessionOptions {
  /**
   * Whether the provider should leave a durable native session behind.
   * Defaults to true. Providers that cannot honor false should no-op.
   */
  persistSession?: boolean;
  /**
   * Model ids added by provider configuration (`models` / `additionalModels`).
   * Providers that validate against runtime-advertised models must accept these.
   */
  configuredModelIds?: readonly string[];
}

/** What a resumed session is for: driving the agent, or reading what it already did. */
export type AgentResumePurpose = "interactive" | "history";

/** Runtime-only intent for a persisted-session resume. Never persist this option. */
export interface AgentResumeSessionOptions {
  /** Defaults to interactive. History loading may be read-only for archived native sessions. */
  purpose?: AgentResumePurpose;
  /** See AgentCreateSessionOptions.configuredModelIds. */
  configuredModelIds?: readonly string[];
}

/**
 * Returned by respondToPermission when the permission resolution requires
 * a follow-up turn (e.g. Codex plan approval → implementation).
 */
export interface AgentPermissionResult {
  followUpPrompt?: AgentPromptInput;
}

export interface UsageReference {
  source: string;
  input: JsonValue;
}

/**
 * A structured limit a provider reported. Routing and Auto Restart prefer this over parsing the
 * failure text, which remains the fallback for providers that only give prose.
 */
export interface ProviderLimitSignal {
  kind: "usage" | "rate" | "billing";
  /** Epoch milliseconds the limit clears, when the provider reported one. */
  resetsAt?: number;
  /** The provider's own window name, such as `five_hour` or `weekly`. */
  window?: string;
  source: "claude" | "codex" | "opencode" | "google" | "http";
}

export interface AgentUsageSession {
  launch?: import("@getpaseo/plugin/server/provider").ProviderLaunch;
  provider: string;
  model?: string;
  env: Record<string, string>;
  sessionKey: string;
}

/** An enabled provider configured with its own env, supplied to host usage discovery. */
export interface ProviderUsageEnvironment {
  /** Base provider ID (the provider a custom provider extends, or its own ID). */
  provider: string;
  /** Provider display label, used to name logins discovered through it. */
  label: string;
  /** Effective launch environment for the provider (sanitized at the usage registry boundary). */
  env: Record<string, string>;
  /** Keys explicitly configured in the provider's own `env` override, when known. */
  configuredEnvKeys?: readonly string[];
  /** Resolved command/args for the provider, used daemon-side to suppress wrapper disk fallback. */
  launch?: Pick<import("@getpaseo/plugin/server/provider").ProviderLaunch, "command" | "args">;
}

export interface AgentSession {
  getUsageReference?(): Promise<UsageReference | null>;
  /** Required native activation after the host registers this caller. Failure
   * aborts registration and releases the runtime without deleting durable history. */
  activateAfterRegistration?(): Promise<void>;
  /** True once close() made this object permanently unusable; hosts replace it via durable resume. */
  isClosed?(): boolean;
  /** Observe an existing native connection; must never create/resume a runtime. */
  nativeMcpSession?():
    | import("../../features/diagnostics/tool-connection-diagnostics/index.js").NativeMcpSession
    | null;
  /** Host-private stage update; no turn, objective or budget mutation. */
  setGoalMode?(input: AgentGoalModeChange, assertCanChange: () => Promise<void>): Promise<void>;
  /** Rechecks the adapter current final native options. Capability flags are not this proof. */
  verifyNativeMcpIsolation?(isolation: "amble-only"): Promise<boolean>;
  verifyBotSlackToolProfile?(): Promise<boolean>;
  /** Persist the session's current handle immediately after an interactive resume. */
  readonly persistenceUpdatedOnResume?: boolean;
  usageSession?(): AgentUsageSession | null;
  readonly provider: AgentProvider;
  readonly id: string | null;
  readonly capabilities: AgentCapabilityFlags;
  /** Composer controls over top-level option keys. Values come from the agent's effective options. */
  readonly controls?: AgentOptionControl[];
  /**
   * How the session ended up different from the options it was opened with, as a patch (`null`
   * removes a key). Set by the time `createSession`/`resumeSession` resolves; the daemon stores it
   * before the agent is published.
   */
  readonly openOptionsPatch?: Record<string, unknown>;
  /** New provider-owned rows to commit on registration. streamHistory must also
   * replay them at their original timestamps; restored sessions omit old rows. */
  readonly initialTimeline?: ImportedTimelineEntry[];
  run(prompt: AgentPromptInput, options?: AgentRunOptions): Promise<AgentRunResult>;
  /** Returns an ID unique across the agent lifetime, including resumed sessions and daemon restarts. */
  startTurn(prompt: AgentPromptInput, options?: AgentRunOptions): Promise<{ turnId: string }>;
  steerActiveTurn?(prompt: AgentPromptInput, options: SteerActiveTurnOptions): Promise<SteerResult>;
  subscribe(
    callback: (event: AgentStreamEvent, delivery?: TimelineDelivery) => void,
    /** Only the timeline owner can decide and acknowledge delivery. */
    options?: { timelineOwner: true },
  ): () => void;
  streamHistory(): AsyncGenerator<AgentStreamEvent>;
  getRuntimeInfo(): Promise<AgentRuntimeInfo>;
  getAvailableModes(): Promise<AgentMode[]>;
  getCurrentMode(): Promise<string | null>;
  setMode(modeId: string): Promise<void | AgentProviderNotice>;
  getPendingPermissions(): AgentPermissionRequest[];
  respondToPermission(
    requestId: string,
    response: AgentPermissionResponse,
  ): Promise<AgentPermissionResult | void>;
  /** Null until a new provider process could resume this session; see docs/providers.md. */
  describePersistence(): AgentPersistenceHandle | null;
  /**
   * Resolve once every foreground turn that predates this call can no longer run or become active.
   * Calling while already idle is a successful no-op. Reject only when foreground ownership is
   * still uncertain.
   */
  interrupt(): Promise<void>;
  /** Forcibly terminate an unresponsive runtime when a graceful interrupt does not settle. */
  forceInterrupt?(): Promise<void>;
  /** Stop one currently owned background item and wait for provider confirmation. */
  stopBackgroundWork?(id: string): Promise<void>;
  /** True only when releasing this runtime loses no background work or pending replies.
   * An optional additional veto: missing methods use daemon baseline eligibility;
   * implemented checks that reject or return false keep the runtime resident. */
  canStopRuntime?(): Promise<boolean>;
  /**
   * True while work this session started will start another turn by itself, such as a
   * background task that reports back when it ends. Recurring triggers do not count.
   */
  hasPendingWakeup?(): boolean;
  /** Release live runtime resources without archiving or deleting the durable native session. */
  close(): Promise<void>;
  /**
   * Conservative, read-only proof that releasing an idle runtime loses no work.
   * Unsupported or incomplete observations return unknown. The manager also checks
   * host-owned turns, permissions, child agents and concurrent lifecycle activity.
   */
  getIdleRuntimeReleaseSafety?(): Promise<"safe" | "busy" | "unknown">;
  /**
   * Whether the turn itself is still winding down, ignoring background tasks, wakeups, tools and
   * goals. After an account limit those belong to the exhausted account and can never finish, so
   * an automatic account switch must not wait on them. Falls back to the release safety.
   */
  getAccountFailoverTurnSafety?(): Promise<"safe" | "busy" | "unknown">;
  /** Inspect an already running native runtime only; must not connect/resume/start one. */
  listCommands?(): Promise<AgentSlashCommand[]>;
  /** A returned model is the effective selection committed by this mutation.
   * Returning void means the requested selection was accepted. No status read is required. */
  setModel?(modelId: string | null): Promise<void | { model: string | null }>;
  previewRewindFiles?(input: { messageId: string }): Promise<{
    files: { path: string; current: string; target: string; revision: string }[];
    insertions?: number;
    deletions?: number;
  }>;
  invalidateRewindCoverage?(): void;
  /** The files the provider's own rewind would change, where it can say. */
  listProviderRewindFiles?(input: { messageId: string }): Promise<string[]>;
  /**
   * The provider's own file rewind, for a provider whose `revertFiles` refuses. Called only after
   * the person chose it over a reviewed restore.
   */
  revertFilesWithProvider?(input: { messageId: string }): Promise<void>;
  completeRewindFiles?(input: {
    messageId: string;
    files: { path: string; target: string }[];
  }): Promise<void>;
  setThinkingOption?(thinkingOptionId: string | null): Promise<void | AgentProviderNotice>;
  /**
   * Apply an options patch. `options` holds only the keys the patch touches, resolved against
   * the `config.json` defaults; `null` means nothing is set for the key, so return it to the
   * session's own default if that can be done. Leave every other setting alone. Throw to reject a
   * value, or a key the running session cannot apply (one the provider reads only when it
   * opens): the daemon stores the patch only when this resolves, so a stored option always
   * describes what runs, and the call is all-or-nothing.
   * Emit nothing from here. Return the options the session ended up with when they differ from
   * the request (a patch, `null` removes a key), for example a value it kept because it could not
   * be reverted; the daemon stores it together with the patch. When a throw leaves the session's
   * state moved anyway, report the moved values once as `options_changed` after the call has
   * ended, so the stored options still match what runs.
   */
  applyOptions?(options: ProviderOptions): Promise<Record<string, unknown> | void>;
  /**
   * Rewinds the provider conversation to before the prompt `messageId`. Resolves with what the
   * provider actually removed; `void` means exactly the target and everything after it. Rejects
   * with `RewindNotAppliedError` only when the conversation is known to be unchanged; any other
   * rejection leaves the outcome unknown, and Amble judges it later from the prompts `streamHistory`
   * replays once the session is resumed.
   */
  revertConversation?(input: { messageId: string }): Promise<ConversationRewindResult | void>;
  revertFiles?(input: { messageId: string }): Promise<void>;
  /** `revertConversation` plus file changes, with the same outcome contract. */
  revertBoth?(input: { messageId: string }): Promise<ConversationRewindResult | void>;
  /**
   * Out-of-band prompt handler. When non-null, the manager runs the returned
   * handler instead of allocating a turn. The handler emits stream events
   * directly via the provided `emit` callback, which routes through the
   * manager's persistence + broadcast pipeline. The active foreground turn
   * (if any) is left untouched, so this is how mid-turn side-effect commands
   * (e.g. /goal pause) reach the provider without canceling the running turn.
   */
  tryHandleOutOfBand?(
    prompt: AgentPromptInput,
    context?: { taskMode?: PromptTaskMode },
  ): {
    /** True when run waits for completion, including any provider-side work. */
    settlesOnReturn?: boolean;
    run(ctx: { emit: (event: AgentStreamEvent) => void }): Promise<void>;
  } | null;
}

export type FetchCatalogOptions = { providerOptions?: ProviderOptions } & (
  | {
      scope: "global";
      force: boolean;
    }
  | {
      scope: "workspace";
      cwd: string;
      force: boolean;
    }
);

export interface ProviderRefreshContext {
  readonly signal: AbortSignal;
  /** Track an upstream operation so timeout errors identify the work still pending. */
  runActivity<T>(name: string, operation: () => Promise<T>): Promise<T>;
}

export interface ProviderCatalog {
  models: AgentModelDefinition[];
  modes: AgentMode[];
  defaultModeId?: string | null;
  /** Part of discovery failed, so the catalogue omits models the provider could not confirm. */
  incomplete?: boolean;
}

export interface ResolveAgentDefaultModeInput {
  config: AgentSessionConfig;
  env?: Record<string, string>;
  signal?: AbortSignal;
}

export interface AgentDraftControls {
  controls: AgentOptionControl[];
  options: ProviderOptions;
}

export interface AgentClientInstallationContext {
  /** Aborted when Amble stops waiting for the result. */
  signal: AbortSignal;
}

export interface AgentClientInstallation {
  installUrl?: string;
  updateUrl?: string;
  inspect?(context: AgentClientInstallationContext): Promise<ProviderInspection>;
  /** See `ProviderInstallation.checkForUpdates` in the plugin contract. */
  checkForUpdates?(context: AgentClientUpdateCheckContext): Promise<ProviderUpdateCheck>;
  /** Runs the provider's updater. See `ProviderInstallation.update` in the plugin contract. */
  update?(context: AgentClientUpdateContext): Promise<ProviderUpdateResult>;
}

export interface AgentClientUpdateCheckContext extends AgentClientInstallationContext {
  /** The version `inspect` reported, as written. Absent when it reported none or there is no `inspect`. */
  installedVersion?: string;
}

export interface AgentClientUpdateContext extends AgentClientInstallationContext {
  report(event: ProviderUpdateReport): void;
}

/** What the daemon gives a provider's diagnostic report. */
export interface AgentClientDiagnosticContext {
  /**
   * The installation as the provider's Installation row shows it, under the same deadline and
   * cache. Undefined when the provider does not report its installation.
   */
  inspectInstallation(): Promise<ProviderInstallationInspection | undefined>;
}

export type AgentClientAvailability =
  | { status: "available" }
  | { status: "unavailable" }
  | { status: "error"; message: string };

/**
 * A client's availability by the one rule everything shares: its detailed check when it has one,
 * otherwise its boolean answer, where false means the binary is missing.
 */
export async function checkClientAvailability(
  client: Pick<AgentClient, "checkAvailability" | "isAvailable">,
  signal?: AbortSignal,
  options?: FetchCatalogOptions,
): Promise<AgentClientAvailability> {
  if (client.checkAvailability) return client.checkAvailability(signal, options);
  return { status: (await client.isAvailable(signal, options)) ? "available" : "unavailable" };
}

/** A provider instance that has a directory of its own. */
export interface NativeSessionStoreInstance {
  directory: string;
  /** What the user set in the instance's own `env`. */
  env: Readonly<Record<string, string>>;
}

export interface AgentClient {
  /** Explicit provider opt-in; setup process lifetime belongs to the requesting session. */
  createNativeAccountSetup?: (
    input: import("../../features/providers/provider-setup/index.js").NativeAccountSetupInput,
  ) => import("../../features/providers/provider-setup/index.js").NativeAccountSetup | undefined;
  /** Trusted adapter admission before any managed native initialization; final session proof is still required. */
  assertNativeMcpIsolation?(isolation: NonNullable<AgentLaunchContext["mcpIsolation"]>): void;
  /**
   * Internal identity of a native session store shared across provider profiles. Pass `instance`
   * for one with its own directory: its launch is not resolved yet, so the settings do not show it.
   */
  nativeSessionStoreKey?(instance?: NativeSessionStoreInstance): string;

  resolveUsageLaunch?(): Promise<
    import("@getpaseo/plugin/server/provider").ProviderLaunch | undefined
  >;
  readonly provider: AgentProvider;
  readonly capabilities: AgentCapabilityFlags;
  /** How ProviderSnapshotManager schedules and caches catalog discovery for this client. */
  readonly catalogRefresh?: ProviderCatalogRefreshMode;
  /** Sessions honor `AgentLaunchContext.wrap`. The provider registry sets it from the provider contract. */
  supportsLaunchWrap?: boolean;
  /** Throw unless the live provider runtime can apply a wrap. Plugin providers connect to learn it. */
  requireLaunchWrap?(): Promise<void>;
  /**
   * Create the agent with `config.providerOptions` (defaults already merged in). Emit nothing
   * about options while creating. If the agent ended up different from the options, say so in the
   * session's `openOptionsPatch`.
   */
  createSession(
    config: AgentSessionConfig,
    launchContext?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
  ): Promise<AgentSession>;
  /** Same contract as `createSession`: open with the options, report any difference in `openOptionsPatch`. */
  resumeSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    launchContext?: AgentLaunchContext,
    options?: AgentResumeSessionOptions,
  ): Promise<AgentSession>;
  /** Equal keys share availability and catalogue discovery within this configured client.
   * Include the execution environment and effective configuration; omit to use target identity.
   * force must not affect identity. Resolve before every cache lookup. */
  getCatalogCacheKey?(options: FetchCatalogOptions): Promise<string | undefined>;
  /**
   * Optional fingerprint (`mtimeMs:size`) of the resolved provider binary, used to invalidate
   * on-disk cached catalogs for `"on_demand"` providers when the CLI changes on disk.
   */
  getCatalogBinaryFingerprint?(options: FetchCatalogOptions): Promise<string | undefined>;
  /**
   * Discover models and modes together. Implementations may use one upstream
   * process, separate upstream calls, static modes, or private helpers; callers
   * outside the provider do not get separate runtime model/mode probes.
   * The registry is responsible for merging configured model overrides.
   * ProviderSnapshotManager supplies a shared context. Providers must pass its
   * signal downstream and finish resource cleanup before rejecting on abort.
   */
  fetchCatalog(
    options: FetchCatalogOptions,
    context?: ProviderRefreshContext,
  ): Promise<ProviderCatalog>;
  /**
   * The permission modes, for a provider whose modes never depend on its runtime, account or
   * project. Reading them starts nothing, so a caller that needs only modes can skip model
   * discovery. Omit it when any mode has to be discovered.
   */
  readonly fixedModes?: readonly AgentMode[];
  /** Apply provider-owned defaults to a model supplied through provider configuration. */
  resolveConfiguredModel?(model: AgentModelDefinition): AgentModelDefinition;
  resolveDefaultModeId?(input: ResolveAgentDefaultModeInput): Promise<string | undefined>;
  resolveCreateConfig?(input: ResolveAgentCreateConfigInput): ResolveAgentCreateConfigResult;
  isCreateConfigUnattended?(input: AgentCreateConfigUnattendedInput): boolean;
  listCommands?(config: AgentSessionConfig): Promise<AgentSlashCommand[]>;
  /**
   * The controls of a draft, with the options a session opened from `config` would run with:
   * `config.providerOptions` (defaults already merged in) plus what the provider resolves
   * natively for the ones nobody set.
   */
  listControls?(config: AgentSessionConfig): Promise<AgentDraftControls>;
  /** Effective options: provider defaults from `config.json` deep-merged with the agent's own. */
  effectiveOptions?(own: ProviderOptions | undefined): ProviderOptions;
  /**
   * Capabilities for a session opened with these provider options (defaults already merged in).
   * Providers whose session capabilities depend on `providerOptions` implement this; others use `capabilities`.
   */
  resolveCapabilities?(providerOptions: ProviderOptions | undefined): AgentCapabilityFlags;
  listImportableSessions?(
    options?: ListImportableSessionsOptions,
  ): Promise<ImportableProviderSession[]>;
  importSession?(
    input: ImportProviderSessionInput,
    context: ImportProviderSessionContext,
  ): Promise<ImportedProviderSession>;
  /**
   * Check availability in the catalogue target when supplied (CLI binary is installed).
   * Returns true if available, false otherwise.
   */
  isAvailable(signal?: AbortSignal, options?: FetchCatalogOptions): Promise<boolean>;
  /** Metadata-only launcher discovery, including while disabled; never starts the provider. */
  checkInstallation?(): Promise<boolean>;
  /**
   * Whether the provider's own runtime exists on this host. False means there is
   * nothing to run (a runtime that was never installed), so the host publishes the
   * entry as `notInstalled` and no picker offers it. A runtime that exists but is
   * failing or unreachable must report true and let its status carry the reason.
   * Omitted means installed; only a provider whose runtime the host can install or
   * remove implements this.
   */
  isInstalled?(): boolean;
  /**
   * Optional daemon-start warm-up. Providers whose first agent pays a heavy
   * runtime start may begin that work here; a failure is logged, not fatal.
   */
  warm?(signal?: AbortSignal): Promise<void>;
  /**
   * Detailed availability check distinguishing a missing binary (`"unavailable"`) from an
   * installed binary that fails readiness checks (`"error"` with an actionable message).
   */
  checkAvailability?(
    signal?: AbortSignal,
    options?: FetchCatalogOptions,
  ): Promise<AgentClientAvailability>;
  getDiagnostic?(context: AgentClientDiagnosticContext): Promise<{ diagnostic: string }>;
  /**
   * Installation links and the installed version. The same contract as plugin providers'
   * `ProviderRegistration.installation`; built-ins resolve their own launch inside `inspect`.
   * Never consulted by availability, discovery, or session creation.
   */
  readonly installation?: AgentClientInstallation;
  /**
   * Archive a durable native session (best-effort). Runtime release belongs to AgentSession.close().
   * Called when Amble archives an agent so the provider's own UI reflects the same state.
   */
  archiveNativeSession?(handle: AgentPersistenceHandle): Promise<void>;
  /**
   * Unarchive a durable native session in the provider.
   * Called before Amble clears its archived flag so provider resume can succeed.
   */
  unarchiveNativeSession?(handle: AgentPersistenceHandle): Promise<void>;
  /**
   * Release any provider-owned resources held by this client (background
   * processes, sockets, cached subprocesses, etc.). Called when the daemon
   * shuts down. Must be idempotent.
   */
  shutdown?(): Promise<void>;
  /**
   * This client was replaced by one built from newer configuration. Release what it holds once no
   * session runs on it. Unlike `shutdown`, it never ends a session or anything other clients share.
   */
  retire?(): void;
}
