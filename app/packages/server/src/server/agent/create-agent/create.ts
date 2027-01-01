// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentSubscriptions } from "../agent-subscriptions/index.js";
import type { AgentPromptSource } from "../agent-messages/index.js";
import type { Logger } from "pino";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import { ManagerError } from "../../../features/manager-suite/manager/index.js";
import { hasPromptImages } from "../../../features/file-previews/image-input/index.js";
import {
  AgentModeEscalationError,
  assertActorMayCreateWith,
  callerCeiling,
  modeStateOfAgent,
  requestedTier,
  selectOrchestrationMode,
  assertOrchestrationMode,
  type WorkerPermissionLevel,
  type ModeChangeActor,
} from "../../../features/agent-session/agent-mode-guard/index.js";
import {
  ambleCeilingLifted,
  ambleGatesOff,
} from "../../../features/safety/amble-permissions/index.js";
import { buildSerializableConfig } from "../agent-projections.js";
import { parseStoredAgentRecord } from "../agent-storage.js";

import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { CreatePaseoWorktreeInput } from "../../paseo-worktree-service.js";
import { expandUserPath, resolvePathFromBase } from "../../path-utils.js";
import { toWorktreeRequestError } from "../../worktree-errors.js";
import type {
  CreateAmbleWorktreeWorkflowFn,
  CreateAmbleWorktreeWorkflowResult,
} from "../../worktree-session.js";
import type { AgentAttachment, FirstAgentContext } from "../../messages.js";
import type { AgentManager, CreateAgentOptions, ManagedAgent } from "../agent-manager.js";
import type {
  AgentMode,
  AgentPromptInput,
  AgentRunOptions,
  AgentSessionConfig,
} from "../agent-sdk-types.js";
import type { AgentStorage } from "../agent-storage.js";
import {
  modeRestrictiveness,
  routeMcpCreation,
  routeSessionCreation,
  type RoutingEnrollment,
} from "../../../features/routing/amble-routing/index.js";
import { pairedDeviceOwner, type AgentOwner } from "../agent-owner.js";
import type {
  ProviderSnapshotManager,
  ResolvedProviderCreateConfig,
} from "../provider-snapshot-manager.js";
import { startCreatedAgentInitialPrompt } from "../agent-prompt.js";
import { resolveCreateAgentTitles } from "../create-agent-title.js";
import { resolveAgentPrompt, type ResolvedAgentPrompt } from "../prompt-attachments.js";
import { resolveClientMessageId } from "../../client-message-id.js";
import { resolveRequiredProviderModel, type ResolvedProviderModel } from "../mcp-shared.js";
import {
  inheritAgentBackground,
  inheritWorkspaceBackground,
  resolveCreateAgentIntent,
} from "./intent.js";
import type { ProviderOptions, UploadedImage } from "@getpaseo/protocol/agent-types";
import { foldFeatureValues, type LegacyFeatureValues } from "../option-controls.js";

/** How a workspace this creation makes inherits its creator's visibility. */
interface McpWorkspaceIntent {
  background?: boolean;
  callerWorkspaceId?: string;
}

export interface CreateAgentCommandDependencies {
  workerPermissionLevel?: WorkerPermissionLevel;
  assertWorkerFreedom?: (
    input: {
      provider: string;
      cwd: string;
      modeId?: string;
      providerOptions?: ProviderOptions;
      availableModes?: readonly AgentMode[];
    },
    ownerSelectedMode?: string,
  ) => Promise<void>;
  ownerWorkerTurn?: object;
  agentSubscriptions?: AgentSubscriptions;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  logger: Logger;
  paseoHome?: string;
  worktreesRoot?: string;
  terminalManager?: TerminalManager | null;
  providerSnapshotManager: Pick<ProviderSnapshotManager, "resolveCreateConfig"> &
    Partial<
      Pick<
        ProviderSnapshotManager,
        | "listModes"
        | "getSnapshot"
        | "validateAgentConfiguration"
        | "classifyMode"
        | "supportsUnattendedCommandFloor"
      >
    >;
  createPaseoWorktree?: CreateAmbleWorktreeWorkflowFn;
  // Mints a fresh directory workspace for a cwd and returns its id.
  ensureWorkspaceForCreate?: EnsureWorkspaceForCreate;
}

export type EnsureWorkspaceForCreate = (
  cwd: string,
  firstAgentContext?: FirstAgentContext,
  context?: { background?: boolean; callerWorkspaceId?: string },
) => Promise<string>;

export interface CreateAgentFromSessionInput {
  crossHostOrchestration?: boolean;
  routingEntryOwner?: boolean | undefined;
  routingEntryBlocked?: boolean | undefined;
  /** Host-only: the chat starts routed. Never taken from a client request. */
  routing?: RoutingEnrollment;
  initializationAdmission?: CreateAgentOptions["initializationAdmission"];
  kind: "session";
  taskMode?: PromptTaskMode;
  /** Trusted host composition admits the inert chat's strict role/context before any native creation. */
  prepareInitialTurn?(agent: ManagedAgent, messageId: string): Promise<{ assertCurrent(): void }>;
  assertCanRun?: () => void;
  /** Host-only: cancels image validation when the request or session ends. */
  imageValidationSignal?: AbortSignal;
  imageInputOwnershipSignal?: AbortSignal;
  /** Host-only: resolves current project consent for the first human turn; never client input. */
  resolveHarnessExperiment?: AgentRunOptions["resolveHarnessExperiment"];
  /** Trusted host-only current authority, rechecked after asynchronous configuration. */
  assertAdmissionCurrent?: () => Promise<void>;
  /** Host-only: workflow-created agents run unattended; never taken from a client request. */
  unattended?: boolean;
  /** Host-only: a person with Publish authority wrote the first message. */
  personRequest?: boolean;
  /** Host-only: this computer's owner wrote the first message from a local client. */
  localOwnerRequest?: true;
  /**
   * Host-only late configuration (e.g. a worktree built for this creation). The returned config
   * is used for provider resolution; a created workspace id replaces the requested workspace.
   */
  buildSessionConfig?: (config: AgentSessionConfig) => Promise<{
    sessionConfig: AgentSessionConfig;
    createdWorkspaceId?: string;
  }>;
  onAgentReady?: (agent: ManagedAgent) => Promise<void>;
  agentId?: string;
  owner?: AgentOwner;
  /** Wire configs from older clients can still carry `featureValues`; they are folded on entry. */
  config: AgentSessionConfig & LegacyFeatureValues;
  workspaceId: string;
  background?: boolean;
  initialPrompt?: string;
  source?: AgentPromptSource;
  clientMessageId?: string;
  outputSchema?: Record<string, unknown>;
  reasoningSummary?: AgentRunOptions["reasoningSummary"];
  images?: Array<{ data: string; mimeType: string }>;
  attachments?: AgentAttachment[];
  resolvedPrompt?: ResolvedAgentPrompt;
  labels: Record<string, string>;
  metadata?: CreateAgentOptions["metadata"];
  env?: Record<string, string>;
  provisionalTitle: string | null;
  firstAgentContext: FirstAgentContext;
}

export interface CreateAgentFromMcpInput {
  /** Host-only: the chat starts routed. Set by the creation seam, not by the caller. */
  routing?: RoutingEnrollment;
  kind: "mcp";
  /** Host-only creation authority, rechecked before and after provider setup. */
  assertCanRun?: () => void;
  /** Trusted host-only current authority, rechecked after asynchronous configuration. */
  assertAdmissionCurrent?: () => Promise<void>;
  provider: string;
  title: string;
  initialPrompt?: string;
  config?: Partial<AgentSessionConfig>;
  cwd?: string;
  workspaceId?: string;
  thinking?: string;
  providerOptions?: ProviderOptions;
  labels?: Record<string, string>;
  mode?: string;
  unattended?: boolean;
  promptFailure?: CreateAgentPromptFailureMode;
  subscribe: boolean;
  internal?: boolean;
  /** Omitted with a caller, the caller agent's own background applies. */
  background?: boolean;
  detached?: boolean;
  owner?: AgentOwner;
  env?: Record<string, string>;
  onCreated?: (created: {
    agentId: string;
    createdWorktree: CreateAmbleWorktreeWorkflowResult | null;
  }) => void | Promise<void>;
  onWorktreeCreated?: (createdWorktree: CreateAmbleWorktreeWorkflowResult) => void;
  callerAgentId?: string;
  /**
   * Who asks for the explicit `mode` / permission-granting `features`. An agent actor is held to
   * its own tier; with a `callerAgentId` and no actor it defaults to that agent.
   */
  modeActor?: ModeChangeActor;
  routingEntryOwner?: true | undefined;
  routingEntryBlocked?: boolean | undefined;
  /** Persisted creator ceiling for this scheduled routed chat. */
  routingModeCeiling?: number | undefined;
  callerContext?: {
    lockedCwd?: string;
    allowCustomCwd?: boolean;
    childAgentDefaultLabels?: Record<string, string>;
  } | null;

  worktree?: {
    worktreeName?: string;
    branchName?: string;
    baseBranch?: string;
    refName?: string;
    action?: "branch-off" | "checkout";
    githubPrNumber?: number;
  };
}

export type CreateAgentCommandInput = CreateAgentFromSessionInput | CreateAgentFromMcpInput;
export type CreateAgentPromptFailureMode = "throw" | "log" | "return-error";

export interface CreateAgentCommandResult {
  snapshot: ManagedAgent;
  liveSnapshot: ManagedAgent;
  initialPromptStarted: boolean;
  initialPromptError: unknown | null;
  createdWorktree?: CreateAmbleWorktreeWorkflowResult;
}

export type BoundCreateAgentCommand = (
  input: CreateAgentCommandInput,
) => Promise<CreateAgentCommandResult>;

function requireResolvedWorkspaceId(workspaceId: string | undefined): string {
  if (!workspaceId) {
    throw new Error("createAgentCommand requires a resolved workspaceId");
  }
  return workspaceId;
}

export function formatProviderModel(provider: string, model: string | null | undefined): string {
  if (!model || provider.includes("/")) {
    return provider;
  }
  return `${provider}/${model}`;
}

function resolveProviderModel(providerValue: string): ResolvedProviderModel {
  const providerInput = providerValue.trim();
  if (providerInput.includes("/")) {
    return resolveRequiredProviderModel(providerInput);
  }
  if (!providerInput) {
    throw new Error("provider is required");
  }
  return { provider: providerInput, model: undefined };
}

interface ResolvedCreateAgent {
  config: AgentSessionConfig;
  createOptions: CreateAgentOptions;
  prompt?: AgentPromptInput;
  uploadedImages?: readonly UploadedImage[];
  source?: AgentPromptSource;
  runOptions?: AgentRunOptions;
  promptFailure: CreateAgentPromptFailureMode;
  promptLogger?: Logger;
  createdWorktree?: CreateAmbleWorktreeWorkflowResult;
}

import { normalizeLyreWireProviderId } from "@getpaseo/protocol/lyre-wire-names";
import {
  isRemovedHostedProvider,
  pickFallbackProvider,
  REMOVED_HOSTED_PROVIDER_NOTICE,
} from "./removed-hosted-provider.js";
import { withoutHostOnlyLabels } from "../reserved-agent-labels.js";

export async function createAgentCommand(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentCommandInput,
): Promise<CreateAgentCommandResult> {
  // COMPAT(lyreWireNames): a v0.1.11 client names the provider `lyre-ai` / `lyre-routing`.
  // Accept it as the current id. Remove after 2027-05-16.
  input =
    input.kind === "session"
      ? {
          ...input,
          config: {
            ...input.config,
            provider: normalizeLyreWireProviderId(input.config.provider),
          },
        }
      : { ...input, provider: normalizeLyreWireProviderId(input.provider) };
  // COMPAT(ambleAiRemoved): a saved selection of the removed hosted provider starts on the default.
  const removedHosted = resolveRemovedHostedSelection(dependencies, input);
  if (removedHosted) input = removedHosted.input;
  // The one seam every creation path shares (session, MCP, Hub, schedules): a `amble-routing`
  // request becomes the first usable entry's real provider before any admission runs.
  const mcpRoute =
    input.kind === "mcp"
      ? routeMcpCreation(input, (strategy) =>
          dependencies.agentManager.resolveRoutingStart(strategy),
        )
      : undefined;
  if (input.kind === "session") input = await routeRoutingCreation(dependencies, input);
  else if (mcpRoute)
    input = mcpRoute.routing
      ? {
          ...mcpRoute.input,
          routing: {
            ...mcpRoute.routing,
            ...(mcpRoute.input.routingModeCeiling !== undefined
              ? { modeCeiling: mcpRoute.input.routingModeCeiling }
              : {}),
          },
        }
      : mcpRoute.input;
  if (input.kind === "session" && input.taskMode === "manager" && !input.prepareInitialTurn)
    throw new ManagerError("MANAGER_UNAVAILABLE");
  const resolved =
    input.kind === "session"
      ? await resolveSessionCreateAgent(dependencies, input)
      : await resolveMcpCreateAgent(dependencies, input, mcpRoute?.savedModeId);
  // Image validation runs before any provider exists, so a rejected or revoked draft creates
  // nothing; the same fence is rechecked once validation settles.
  const pendingAdmission = validateCreateAdmission(dependencies, input, resolved);
  if (pendingAdmission) await pendingAdmission;
  input.assertCanRun?.();

  const snapshot =
    input.kind === "session" && input.taskMode === "manager"
      ? await createAdmittedManager(dependencies, input, resolved)
      : await dependencies.agentManager.createAgent(
          resolved.config,
          input.kind === "session" ? input.agentId : undefined,
          resolved.createOptions,
        );

  if (removedHosted)
    await dependencies.agentManager
      .appendTimelineItem(snapshot.id, {
        type: "notification",
        level: "warning",
        message: REMOVED_HOSTED_PROVIDER_NOTICE,
      })
      .catch(() => undefined);

  // The readiness callback may await host work (journals, team admission). Authority is
  // rechecked afterwards so a revoked creator cannot start the first turn.
  await notifyCreated(input, resolved, snapshot);

  let liveSnapshot = snapshot;
  let initialPromptStarted = false;
  let initialPromptError: unknown | null = null;
  // Read once: `input` is reassigned above, so a separate flag would not narrow it.
  const subscriberAgentId =
    input.kind === "mcp" && input.subscribe ? input.callerAgentId : undefined;
  if (subscriberAgentId) {
    await requireAgentSubscriptions(dependencies).subscribe({
      subscriberAgentId,
      targetAgentId: snapshot.id,
      boundToParent: !(input.kind === "mcp" && input.detached),
      initiallyActive: resolved.prompt !== undefined,
      awaitingInitialRun: resolved.prompt !== undefined,
    });
  }

  if (resolved.prompt !== undefined) {
    const sendResult = await sendInitialPrompt(dependencies, resolved, snapshot).catch(
      async (error) => {
        if (subscriberAgentId) {
          await dependencies.agentSubscriptions?.unsubscribe({
            subscriberAgentId,
            targetAgentId: snapshot.id,
          });
        }
        throw error;
      },
    );
    initialPromptStarted = sendResult.started;
    liveSnapshot = sendResult.liveSnapshot;
    initialPromptError = sendResult.error ?? null;
  }

  return {
    snapshot,
    liveSnapshot,
    initialPromptStarted,
    initialPromptError,
    ...(resolved.createdWorktree ? { createdWorktree: resolved.createdWorktree } : {}),
  };
}

function validateCreateAdmission(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentCommandInput,
  resolved: ResolvedCreateAgent,
): Promise<void> | undefined {
  const current = input.assertAdmissionCurrent;
  if (!hasPromptImages(resolved.prompt) && !current) {
    input.assertCanRun?.();
    return undefined;
  }
  return (async () => {
    if (hasPromptImages(resolved.prompt))
      resolved.prompt = await dependencies.agentManager.validateImagePrompt(
        resolved.prompt,
        resolved.runOptions,
      );
    input.assertCanRun?.();
    if (current) await current();
    input.assertCanRun?.();
  })();
}

async function notifyCreated(
  input: CreateAgentCommandInput,
  resolved: ResolvedCreateAgent,
  snapshot: ManagedAgent,
): Promise<void> {
  if (input.kind === "session") await input.onAgentReady?.(snapshot);
  else
    await input.onCreated?.({
      agentId: snapshot.id,
      createdWorktree: resolved.createdWorktree ?? null,
    });
  resolved.runOptions?.assertCanRun?.();
  input.assertCanRun?.();
}

function resolveRemovedHostedSelection(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentCommandInput,
): { input: CreateAgentCommandInput } | null {
  const requested = input.kind === "session" ? input.config.provider : input.provider;
  if (!isRemovedHostedProvider(requested)) return null;
  const cwd = input.kind === "session" ? input.config.cwd : (input.cwd ?? input.config?.cwd);
  const snapshot = dependencies.providerSnapshotManager.getSnapshot?.(cwd);
  const fallback = snapshot
    ? pickFallbackProvider(snapshot.records.map((record) => record.entry))
    : null;
  // With no ready provider the original request keeps its normal unavailable-provider answer.
  if (!fallback) return null;
  if (input.kind === "session") {
    // The hosted model, mode and thinking choice do not exist on the fallback: drop them so the
    // fallback provider's defaults apply.
    const { model: _model, modeId: _mode, thinkingOptionId: _thinking, ...rest } = input.config;
    return { input: { ...input, config: { ...rest, provider: fallback } } };
  }
  const { mode: _mode, thinking: _thinking, config: savedConfig, ...rest } = input;
  const { model: _model, ...config } = savedConfig ?? {};
  return {
    input: { ...rest, provider: fallback, config } as CreateAgentCommandInput,
  };
}

/** Saved routing settings apply only to chats this computer's Owner holds. */
function isOwnerHeld(
  dependencies: CreateAgentCommandDependencies,
  owner: AgentOwner | undefined,
): boolean {
  return !owner || dependencies.agentManager.isOwnerHeld(owner);
}

async function routeRoutingCreation(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromSessionInput,
): Promise<CreateAgentFromSessionInput> {
  const routed = routeSessionCreation(input, (strategy) =>
    dependencies.agentManager.resolveRoutingStart(strategy),
  );
  if (!routed.routing) return routed.input;
  const routedInput =
    (input.routingEntryOwner || input.source?.kind === "agent-message") &&
    isOwnerHeld(dependencies, input.owner)
      ? routed.input
      : await keepValidRoutingDefaultMode(dependencies, routed.input);
  const chosen =
    input.source?.kind !== "agent-message" && isOwnerHeld(dependencies, input.owner)
      ? await applyRequestedRoutingSettings(dependencies, input.config, routedInput)
      : routedInput;
  return { ...chosen, routing: routed.routing };
}

/**
 * A new chat's picker shows the starting connection's own thinking, permission mode and options.
 * Each choice applies only if that connection still supports it; otherwise its default stands, so
 * a list that moved on since the picker was drawn never fails the chat.
 */
async function applyRequestedRoutingSettings(
  dependencies: CreateAgentCommandDependencies,
  requested: CreateAgentFromSessionInput["config"],
  routed: CreateAgentFromSessionInput,
): Promise<CreateAgentFromSessionInput> {
  const { modeId, thinkingOptionId, providerOptions } = requested;
  if (!modeId && !thinkingOptionId && !providerOptions) return routed;
  const { provider, cwd, model } = routed.config;
  const issues = await dependencies.providerSnapshotManager
    .validateAgentConfiguration?.({
      provider,
      cwd,
      model,
      modeId,
      thinkingOptionId,
      providerOptions,
    })
    .catch(() => undefined);
  const rejected = new Set(issues?.map((issue) => issue.path[0]));
  const usable = (field: string) => issues !== undefined && !rejected.has(field);
  return {
    ...routed,
    config: {
      ...routed.config,
      ...(modeId && usable("modeId") ? { modeId } : {}),
      ...(thinkingOptionId && usable("thinkingOptionId") ? { thinkingOptionId } : {}),
      providerOptions: usable("providerOptions") ? providerOptions : undefined,
    },
  };
}

/**
 * The entry's saved default mode applies only if its provider still offers it; a mode removed
 * since it was saved must not make chat creation fail, so it falls back to the provider default.
 */
async function keepValidRoutingDefaultMode(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromSessionInput,
): Promise<CreateAgentFromSessionInput> {
  const { modeId, provider, cwd } = input.config;
  if (!modeId) return input;
  const modes = await dependencies.providerSnapshotManager
    .listModes?.({ provider, cwd })
    .catch(() => undefined);
  if (modes?.some((mode) => mode.id === modeId)) return input;
  return { ...input, config: { ...input.config, modeId: undefined } };
}

async function createAdmittedManager(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromSessionInput,
  resolved: ResolvedCreateAgent,
): Promise<ManagedAgent> {
  if (
    resolved.config.internal ||
    dependencies.agentManager.managerCoordinatorUnavailableReason(resolved.config.provider)
  )
    throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
  const id = z.guid().parse(input.agentId ?? randomUUID());
  if (await dependencies.agentStorage.get(id))
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  resolved.runOptions?.assertCanRun?.();
  const timestamp = new Date().toISOString();
  await dependencies.agentStorage.upsert(
    parseStoredAgentRecord({
      id,
      provider: resolved.config.provider,
      cwd: resolved.config.cwd,
      workspaceId: resolved.createOptions.workspaceId,
      owner: resolved.createOptions.owner,
      labels: resolved.createOptions.labels ?? {},
      config: buildSerializableConfig(resolved.config),
      title: input.provisionalTitle,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastStatus: "idle",
      persistence: null,
      lastUserMessageAt: null,
    }),
  );
  resolved.runOptions?.assertCanRun?.();
  const inert = await dependencies.agentManager.loadStoredAgentHistory(id);
  const messageId = resolveClientMessageId(resolved.runOptions?.clientMessageId);
  const admission = await input.prepareInitialTurn!(inert, messageId);
  const originalGuard = resolved.runOptions?.assertCanRun;
  const assertCurrent = () => {
    originalGuard?.();
    admission.assertCurrent();
  };
  assertCurrent();
  if (!dependencies.agentManager.isManagerCoordinator(id))
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  resolved.runOptions = {
    ...resolved.runOptions,
    clientMessageId: messageId,
    taskMode: "manager",
    assertCanRun: assertCurrent,
  };
  return dependencies.agentManager.getAgent(id) ?? inert;
}

async function resolveSessionCreateConfig(params: {
  dependencies: CreateAgentCommandDependencies;
  input: CreateAgentFromSessionInput;
  builtSessionConfig: AgentSessionConfig;
  creator: ManagedAgent | null;
  creatorMode: ReturnType<typeof modeStateOfAgent> | null;
  creatorId: string | undefined;
  ceiling: number | undefined;
  remoteWorkerPermission: WorkerPermissionLevel | undefined;
}): Promise<ResolvedProviderCreateConfig> {
  const {
    dependencies,
    input,
    builtSessionConfig,
    creator,
    creatorMode,
    creatorId,
    ceiling,
    remoteWorkerPermission,
  } = params;
  let selectedModes: readonly AgentMode[] | undefined;
  let selectedRemoteMode: string | undefined;
  const selectRemoteWorkerMode = (modes: readonly AgentMode[]) => {
    selectedModes = modes;
    const approved = builtSessionConfig.modeId;
    // The source checked the caller's actual authority. Only narrow the exact
    // mode it forwarded. A missing or unclassified mode cannot prove that bound.
    if (!approved || !modes.some((mode) => mode.id === approved) || !requestedTier(approved, modes))
      throw new Error(
        "Cross-computer orchestration requires an explicit, recognized permission mode.",
      );
    selectedRemoteMode = selectOrchestrationMode({
      provider: builtSessionConfig.provider,
      level: remoteWorkerPermission!,
      modes,
      minimum: Math.max(ceiling ?? 1, requestedTier(approved, modes)),
      allowed: (id) =>
        requestedTier(id, modes) > 1 ||
        dependencies.providerSnapshotManager.supportsUnattendedCommandFloor?.(
          builtSessionConfig.provider,
        ) === true,
    });
    return selectedRemoteMode;
  };
  const savedModeId =
    input.routing &&
    (input.source?.kind === "agent-message" ? creator : input.routingEntryOwner) &&
    isOwnerHeld(dependencies, input.owner)
      ? builtSessionConfig.modeId
      : undefined;
  const providerSupportsUnattendedFloor =
    remoteWorkerPermission !== undefined &&
    dependencies.providerSnapshotManager.supportsUnattendedCommandFloor?.(
      builtSessionConfig.provider,
    ) === true;
  const resolvedCreateConfig = await dependencies.providerSnapshotManager.resolveCreateConfig({
    cwd: builtSessionConfig.cwd,
    provider: builtSessionConfig.provider,
    requestedMode:
      input.routing && input.source?.kind === "agent-message"
        ? undefined
        : builtSessionConfig.modeId,
    ...(remoteWorkerPermission
      ? { selectMode: selectRemoteWorkerMode }
      : ceiling !== undefined || (creatorMode && creatorId && savedModeId)
        ? {
            selectMode: (modes) => {
              selectedModes = modes;
              return selectRoutingCreationMode(
                savedModeId,
                modes,
                ceiling ?? (creatorMode ? callerCeiling(creatorMode) : 3),
                creator && creatorId
                  ? (modeId) =>
                      creatorMayUseRoutingMode(
                        dependencies.agentManager,
                        { kind: "agent", callerAgentId: creatorId },
                        builtSessionConfig.provider,
                        modeId,
                        modes,
                      )
                  : undefined,
                true,
                ceiling !== undefined,
              );
            },
          }
        : savedModeId
          ? {
              selectMode: (modes) => selectRoutingCreationMode(savedModeId, modes),
            }
          : {}),
    providerOptions: builtSessionConfig.providerOptions,
    parent: null,
    unattended:
      (input.unattended ?? false) ||
      (remoteWorkerPermission === "full" && providerSupportsUnattendedFloor),
  });
  if (
    ceiling !== undefined &&
    (!resolvedCreateConfig.modeId ||
      requestedTier(resolvedCreateConfig.modeId, selectedModes) < ceiling)
  )
    throw new AgentModeEscalationError(resolvedCreateConfig.modeId ?? "provider default");
  if (remoteWorkerPermission) {
    assertResolvedWorkerPermissions(dependencies, {
      provider: builtSessionConfig.provider,
      cwd: builtSessionConfig.cwd,
      level: remoteWorkerPermission,
      modeId: resolvedCreateConfig.modeId,
      selectedModeId: selectedRemoteMode,
      modes: selectedModes,
      providerOptions: resolvedCreateConfig.providerOptions,
    });
  }
  return resolvedCreateConfig;
}

async function resolveSessionCreateAgent(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromSessionInput,
): Promise<ResolvedCreateAgent> {
  const trimmedPrompt = input.initialPrompt?.trim();
  const built = input.buildSessionConfig
    ? await input.buildSessionConfig(input.config)
    : { sessionConfig: foldFeatureValues(input.config) };
  const builtSessionConfig = built.sessionConfig;
  const creatorId =
    input.routing && input.source?.kind === "agent-message" && !input.source.serverId
      ? input.source.agentId
      : undefined;
  const creator = creatorId ? dependencies.agentManager.getAgent(creatorId) : null;
  const routing = (await ambleGatesOff(creatorId))
    ? input.routing
    : inheritRoutingModeCeiling(input.routing, creator, dependencies.agentManager, creatorId);
  const creatorMode = creator ? modeStateOfAgent(creator) : null;
  const ceiling = routing?.modeCeiling;
  const remoteWorkerPermission = input.crossHostOrchestration
    ? dependencies.workerPermissionLevel
    : undefined;
  const resolvedCreateConfig = await resolveSessionCreateConfig({
    dependencies,
    input,
    builtSessionConfig,
    creator,
    creatorMode,
    creatorId,
    ceiling,
    remoteWorkerPermission,
  });
  const sessionConfig: AgentSessionConfig = {
    ...builtSessionConfig,
    modeId: resolvedCreateConfig.modeId,
    providerOptions: resolvedCreateConfig.providerOptions,
  };
  const { prompt, uploadedImages } =
    input.resolvedPrompt ??
    (await resolveAgentPrompt({
      paseoHome: dependencies.paseoHome,
      text: trimmedPrompt ?? "",
      images: input.images,
      attachments: input.attachments,
      logger: dependencies.logger,
    }));
  const hasPromptContent = Array.isArray(prompt) ? prompt.length > 0 : prompt.length > 0;
  // The first message is recorded under its id, with its images. Clients that send none (the
  // CLI, plugins) get one here, as the app's own sends already carry one.
  const clientMessageId = resolveClientMessageId(input.clientMessageId);
  const runOptions = buildSessionInitialRunOptions(input, clientMessageId);
  const workspaceId = built.createdWorkspaceId ?? input.workspaceId;

  return {
    config: sessionConfig,
    createOptions: {
      owner: input.owner ?? inheritedSessionOwner(dependencies, input),
      ...(input.initializationAdmission
        ? { initializationAdmission: input.initializationAdmission }
        : {}),
      approveProjectResources: true,
      labels: withoutHostOnlyLabels(input.labels),
      ...(routing ? { routing } : {}),
      metadata: input.metadata,
      initialPrompt: trimmedPrompt,
      env: input.env,
      initialTitle: input.provisionalTitle,
      // Amble never persists an internal agent, so nothing could resume its
      // provider session either. Same as the daemon's own ephemeral helpers.
      ...(sessionConfig.internal ? { persistSession: false } : {}),
      workspaceId: requireResolvedWorkspaceId(workspaceId),
      background: input.background,
    },
    prompt: hasPromptContent ? prompt : undefined,
    ...(uploadedImages.length > 0 ? { uploadedImages } : {}),
    source: input.source,
    runOptions,
    // Registration commits creation. First-turn failures belong to the created agent.
    promptFailure: "return-error",
    promptLogger: dependencies.logger.child({ clientMessageId }),
  };
}

function buildSessionInitialRunOptions(
  input: CreateAgentFromSessionInput,
  clientMessageId: string,
): AgentRunOptions {
  const options: AgentRunOptions = {
    ...(input.routingEntryBlocked !== undefined
      ? { routingEntryBlocked: input.routingEntryBlocked }
      : {}),
    ...(input.taskMode ? { taskMode: input.taskMode } : {}),
    ...(input.personRequest ? { personRequest: true } : {}),
    ...(input.localOwnerRequest ? { localOwnerRequest: true as const } : {}),
    ...(input.outputSchema ? { outputSchema: input.outputSchema } : {}),
    ...(input.reasoningSummary !== undefined ? { reasoningSummary: input.reasoningSummary } : {}),
    clientMessageId,
    ...(input.assertCanRun ? { assertCanRun: input.assertCanRun } : {}),
    ...(input.resolveHarnessExperiment
      ? { resolveHarnessExperiment: input.resolveHarnessExperiment }
      : {}),
    ...(input.imageValidationSignal ? { imageValidationSignal: input.imageValidationSignal } : {}),
    ...(input.imageInputOwnershipSignal
      ? { imageInputOwnershipSignal: input.imageInputOwnershipSignal }
      : {}),
  };
  return options;
}

/** A chat created by a local agent is its subagent and keeps a paired device's stamp. */
function inheritedSessionOwner(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromSessionInput,
): AgentOwner | undefined {
  const source = input.source;
  if (source?.kind !== "agent-message" || source.serverId) return undefined;
  return pairedDeviceOwner(dependencies.agentManager.getAgent(source.agentId)?.owner);
}

export async function resolveMcpCreateAgent(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromMcpInput,
  savedModeId?: string,
): Promise<ResolvedCreateAgent> {
  const resolvedProviderModel = resolveProviderModel(input.provider);
  const provider = resolvedProviderModel.provider;
  const parentAgent = input.callerAgentId
    ? requireParentAgent(dependencies.agentManager, input.callerAgentId)
    : null;
  const routing = (await ambleGatesOff(parentAgent?.id))
    ? input.routing
    : inheritRoutingModeCeiling(input.routing, parentAgent, dependencies.agentManager);
  if (routing) input = { ...input, routing };
  const cwd = resolveMcpInitialCwd(input, parentAgent);
  const workspaceIntent = {
    background: inheritWorkspaceBackground(input.background, parentAgent),
    callerWorkspaceId: parentAgent?.workspaceId,
  };
  const { resolvedCwd, createdWorkspaceId, createdWorktree } = await resolveMcpCwd({
    dependencies,
    cwd,
    worktree: input.worktree,
    initialPrompt: input.initialPrompt ?? "",
    workspaceIntent,
  });
  if (createdWorktree) input.onWorktreeCreated?.(createdWorktree);
  const intent = await resolveCreateAgentIntent({
    explicitWorkspaceId: createdWorkspaceId ?? input.workspaceId,
    caller: parentAgent
      ? {
          id: parentAgent.id,
          cwd: parentAgent.cwd,
          workspaceId: parentAgent.workspaceId,
        }
      : null,
    labels: withoutHostOnlyLabels(input.labels),
    childAgentDefaultLabels: input.callerContext?.childAgentDefaultLabels,
    detached: input.detached ?? false,
    resolveWorkspace: async (workspaceId) => ({ workspaceId, cwd: resolvedCwd }),
    createWorkspace: async () => ({
      workspaceId: requireResolvedWorkspaceId(
        await ensureWorkspaceForMcpCreate(
          dependencies,
          resolvedCwd,
          input.initialPrompt ?? "",
          workspaceIntent,
        ),
      ),
      cwd: resolvedCwd,
    }),
  });
  const resolvedCreateConfig = await resolveMcpProviderCreateConfig({
    dependencies,
    input,
    provider,
    resolvedCwd,
    parentAgent,
    savedModeId,
  });

  const trimmedPrompt = input.initialPrompt?.trim() ?? "";
  const runOptions = buildMcpInitialRunOptions(input);
  return {
    config: buildMcpSessionConfig({
      input,
      resolvedProviderModel,
      provider,
      resolvedCwd: intent.cwd,
      trimmedPrompt,
      resolvedMode: resolvedCreateConfig.modeId,
      resolvedProviderOptions: resolvedCreateConfig.providerOptions,
    }),
    createOptions: {
      ...(Object.keys(intent.labels).length > 0 ? { labels: intent.labels } : {}),
      ...(input.routing ? { routing: input.routing } : {}),
      workspaceId: intent.workspaceId,
      owner: input.owner ?? pairedDeviceOwner(parentAgent?.owner),
      background: inheritAgentBackground(input.background, parentAgent),
      env: input.env,
    },
    prompt: trimmedPrompt ? trimmedPrompt : undefined,
    runOptions: Object.keys(runOptions).length ? runOptions : undefined,
    source: input.callerAgentId
      ? { kind: "agent-message", agentId: input.callerAgentId }
      : undefined,
    createdWorktree,
    promptFailure: input.promptFailure ?? "log",
  };
}

function buildMcpInitialRunOptions(input: CreateAgentFromMcpInput): AgentRunOptions {
  return {
    ...(input.assertCanRun ? { assertCanRun: input.assertCanRun } : {}),
    ...(input.routingEntryBlocked !== undefined
      ? { routingEntryBlocked: input.routingEntryBlocked }
      : {}),
  };
}

function resolveMcpInitialCwd(
  input: CreateAgentFromMcpInput,
  parentAgent: ManagedAgent | null,
): string {
  if (!parentAgent) {
    return expandUserPath(input.cwd ?? process.cwd());
  }
  return resolveChildAgentCwd({
    parentCwd: parentAgent.cwd,
    requestedCwd: input.cwd,
    lockedCwd: input.callerContext?.lockedCwd,
    allowCustomCwd: input.callerContext?.allowCustomCwd ?? true,
  });
}

interface McpProviderCreateInput {
  dependencies: CreateAgentCommandDependencies;
  input: CreateAgentFromMcpInput;
  provider: string;
  resolvedCwd: string;
  parentAgent: ManagedAgent | null;
  savedModeId: string | undefined;
}

type AgentModeActor = Extract<ModeChangeActor, { kind: "agent" }>;

interface McpModeSelection {
  modeId: string | undefined;
  modes: readonly AgentMode[];
}

function shouldUseSavedRoutingMode(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromMcpInput,
  agentCreator: AgentModeActor | undefined,
  ceiling: number | undefined,
): boolean {
  return Boolean(
    input.routing &&
    isOwnerHeld(dependencies, input.owner) &&
    !input.routingEntryBlocked &&
    (input.routingEntryOwner || agentCreator || ceiling !== undefined),
  );
}

function localOwnerSelectsWorkerMode(
  dependencies: CreateAgentCommandDependencies,
  input: CreateAgentFromMcpInput,
  workerPermissionLevel: WorkerPermissionLevel | undefined,
  agentCreator: AgentModeActor | undefined,
  ownerTurn: object | undefined,
): boolean {
  return Boolean(
    workerPermissionLevel &&
    !input.routing &&
    agentCreator &&
    ownerTurn &&
    dependencies.agentManager.getLocalOwnerTurn(agentCreator.callerAgentId) === ownerTurn,
  );
}

function workerModeMinimum(
  input: CreateAgentFromMcpInput,
  parent: ReturnType<typeof modeStateOfAgent> | null,
  agentCreator: AgentModeActor | undefined,
  ownerSelectsLocalMode: boolean,
  requiredCeiling: number | undefined,
  modes: readonly AgentMode[],
): number {
  return Math.max(
    requiredCeiling ?? 1,
    !ownerSelectsLocalMode && agentCreator && parent ? callerCeiling(parent) : 1,
    input.config?.managerCoordinator === false && input.mode
      ? requestedTier(input.mode, modes) || 5
      : 1,
  );
}

function createWorkerModeSelector(params: {
  provider: string;
  input: CreateAgentFromMcpInput;
  level: WorkerPermissionLevel;
  parent: ReturnType<typeof modeStateOfAgent> | null;
  agentCreator: AgentModeActor | undefined;
  ownerSelectsLocalMode: boolean;
  requiredCeiling: number | undefined;
  floorSupported: boolean;
  state: { selection?: McpModeSelection };
}): (modes: readonly AgentMode[]) => string {
  return (modes) => {
    const modeId = selectOrchestrationMode({
      provider: params.provider,
      level: params.level,
      modes,
      minimum: workerModeMinimum(
        params.input,
        params.parent,
        params.agentCreator,
        params.ownerSelectsLocalMode,
        params.requiredCeiling,
        modes,
      ),
      allowed: (id) => requestedTier(id, modes) > 1 || params.floorSupported,
    });
    params.state.selection = { modeId, modes };
    return modeId;
  };
}

function createRoutingModeSelector(params: {
  dependencies: CreateAgentCommandDependencies;
  provider: string;
  input: CreateAgentFromMcpInput;
  agentCreator: AgentModeActor | undefined;
  explicitMode: string | undefined;
  savedModeId: string | undefined;
  useSaved: boolean;
  minimum: number;
  planning: boolean;
  requiredCeiling: number | undefined;
  ceiling: number | undefined;
  state: { selection?: McpModeSelection };
}): ((modes: readonly AgentMode[]) => string | undefined) | undefined {
  const { agentCreator, ceiling, input } = params;
  if (
    !input.routing ||
    (params.requiredCeiling === undefined && !(params.useSaved && params.savedModeId)) ||
    (params.explicitMode !== undefined && !params.planning && ceiling === undefined)
  )
    return undefined;
  return (modes) => {
    const modeId =
      params.explicitMode ??
      selectRoutingCreationMode(
        params.useSaved ? params.savedModeId : undefined,
        modes,
        params.minimum,
        agentCreator
          ? (id) =>
              creatorMayUseRoutingMode(
                params.dependencies.agentManager,
                agentCreator,
                params.provider,
                id,
                modes,
              )
          : undefined,
        params.planning || (params.minimum > 1 && Boolean(agentCreator || ceiling !== undefined)),
        params.planning || (ceiling !== undefined && ceiling > 1),
      );
    params.state.selection = { modeId, modes };
    return modeId;
  };
}

async function enforceMcpWorkerPermissions(params: {
  dependencies: CreateAgentCommandDependencies;
  provider: string;
  resolvedCwd: string;
  level: WorkerPermissionLevel | undefined;
  ownerSelectsLocalMode: boolean;
  ownerTurn: object | undefined;
  agentCreator: AgentModeActor | undefined;
  selection: McpModeSelection | undefined;
  resolved: ResolvedProviderCreateConfig;
}): Promise<void> {
  const { dependencies, selection, level } = params;
  if (!level) return;
  const target = {
    provider: params.provider,
    cwd: params.resolvedCwd,
    modeId: params.resolved.modeId,
    providerOptions: dependencies.agentManager.effectiveOptionsFor(
      params.provider,
      params.resolved.providerOptions,
    ),
    availableModes: selection?.modes,
  };
  assertResolvedWorkerPermissions(dependencies, {
    ...target,
    level,
    selectedModeId: selection?.modeId,
    modes: selection?.modes,
    providerOptions: params.resolved.providerOptions,
  });
  await dependencies.assertWorkerFreedom?.(
    target,
    params.ownerSelectsLocalMode ? selection?.modeId : undefined,
  );
  if (
    params.ownerSelectsLocalMode &&
    params.agentCreator &&
    dependencies.agentManager.getLocalOwnerTurn(params.agentCreator.callerAgentId) !==
      params.ownerTurn
  )
    throw new Error("The owner turn ended before the worker could be created.");
}

async function resolveMcpProviderCreateConfig(
  params: McpProviderCreateInput,
): Promise<{ modeId?: string; providerOptions?: ProviderOptions }> {
  const passthroughConfig = params.input.config;
  const { workerPermissionLevel } = params.dependencies;
  const explicitMode = workerPermissionLevel
    ? undefined
    : (params.input.mode ?? passthroughConfig?.modeId);
  const parent = params.parentAgent ? modeStateOfAgent(params.parentAgent) : null;
  const planning = isPlanningCreator(parent);
  const modeActor =
    params.input.modeActor ??
    (params.input.callerAgentId
      ? ({ kind: "agent", callerAgentId: params.input.callerAgentId } as const)
      : undefined);
  const agentCreator = parent && modeActor?.kind === "agent" ? modeActor : undefined;
  const ceiling = params.input.routing?.modeCeiling;
  const requiredCeiling = planning ? 4 : ceiling;
  // Only the owner-selected startup mode may exceed a local caller's current
  // mode. Routed agents keep their existing ceilings and failover constraints.
  const ownerTurn = params.dependencies.ownerWorkerTurn;
  const ownerSelectsLocalMode = localOwnerSelectsWorkerMode(
    params.dependencies,
    params.input,
    workerPermissionLevel,
    agentCreator,
    ownerTurn,
  );
  const minimum = requiredCeiling ?? (agentCreator && parent ? callerCeiling(parent) : 3);
  const useSaved = shouldUseSavedRoutingMode(
    params.dependencies,
    params.input,
    agentCreator,
    ceiling,
  );
  const floorSupported =
    workerPermissionLevel !== undefined &&
    params.dependencies.providerSnapshotManager.supportsUnattendedCommandFloor?.(
      params.provider,
    ) === true;
  const state: { selection?: McpModeSelection } = {};
  const selectMode = workerPermissionLevel
    ? createWorkerModeSelector({
        provider: params.provider,
        input: params.input,
        level: workerPermissionLevel,
        parent,
        agentCreator,
        ownerSelectsLocalMode,
        requiredCeiling,
        floorSupported,
        state,
      })
    : createRoutingModeSelector({
        dependencies: params.dependencies,
        provider: params.provider,
        input: params.input,
        agentCreator,
        explicitMode,
        savedModeId: params.savedModeId,
        useSaved,
        minimum,
        planning,
        requiredCeiling,
        ceiling,
        state,
      });
  // Provider validation of the mode id runs first so an invalid id keeps its existing error.
  const resolved = await params.dependencies.providerSnapshotManager.resolveCreateConfig({
    cwd: params.resolvedCwd,
    provider: params.provider,
    requestedMode: explicitMode,
    ...(selectMode ? { selectMode } : {}),
    providerOptions: mergeMcpProviderOptions(params.input),
    parent: params.parentAgent,
    unattended:
      (params.input.unattended ?? false) || (workerPermissionLevel === "full" && floorSupported),
  });
  await enforceMcpWorkerPermissions({
    dependencies: params.dependencies,
    provider: params.provider,
    resolvedCwd: params.resolvedCwd,
    level: workerPermissionLevel,
    ownerSelectsLocalMode,
    ownerTurn,
    agentCreator,
    selection: state.selection,
    resolved,
  });
  const requestedMode = workerPermissionLevel
    ? resolved.modeId
    : (state.selection?.modeId ?? explicitMode);
  if (modeActor)
    await assertMcpCreatorMode(
      params,
      modeActor,
      ownerSelectsLocalMode ? undefined : requestedMode,
      state.selection?.modes,
    );
  if (
    params.input.routing &&
    requiredCeiling !== undefined &&
    requiredCeiling > 1 &&
    (!resolved.modeId || requestedTier(resolved.modeId, state.selection?.modes) < requiredCeiling)
  )
    throw new AgentModeEscalationError(resolved.modeId ?? "provider default");
  return resolved;
}

function assertResolvedWorkerPermissions(
  dependencies: CreateAgentCommandDependencies,
  input: {
    provider: string;
    cwd: string;
    level: WorkerPermissionLevel;
    modeId?: string;
    selectedModeId?: string;
    modes?: readonly AgentMode[];
    providerOptions?: ProviderOptions;
  },
): void {
  const { agentManager, providerSnapshotManager } = dependencies;
  const unattended =
    providerSnapshotManager.classifyMode?.({
      provider: input.provider,
      cwd: input.cwd,
      modeId: input.modeId ?? null,
      providerOptions: agentManager.effectiveOptionsFor(input.provider, input.providerOptions),
      availableModes: input.modes,
    }).isUnattended ?? false;
  const unattendedCommandFloor =
    providerSnapshotManager.supportsUnattendedCommandFloor?.(input.provider) === true;
  // An unattended option may bypass prompts independently of the selected mode.
  const selectedTier = input.selectedModeId ? requestedTier(input.selectedModeId, input.modes) : 0;
  assertOrchestrationMode({
    ...input,
    modeId:
      input.modeId === input.selectedModeId && (!unattended || selectedTier === 1)
        ? input.modeId
        : undefined,
    unattended,
    unattendedCommandFloor,
  });
}

async function assertMcpCreatorMode(
  params: McpProviderCreateInput,
  modeActor: ModeChangeActor,
  requestedMode: string | undefined,
  selectedModes: readonly AgentMode[] | undefined,
): Promise<void> {
  const { providerSnapshotManager, agentManager } = params.dependencies;
  if (await ambleCeilingLifted(modeActor)) return;
  const targetModes =
    requestedMode !== undefined && modeActor.kind === "agent"
      ? (selectedModes ??
        (await providerSnapshotManager
          .listModes?.({ provider: params.provider, cwd: params.resolvedCwd })
          .catch(() => undefined)))
      : undefined;
  assertActorMayCreateWith({
    actor: modeActor,
    lookup: agentManager,
    provider: params.provider,
    modeId: requestedMode,
    modes: targetModes,
    featureValues: mergeMcpProviderOptions(params.input),
  });
}

function selectRoutingCreationMode(
  savedModeId: string | undefined,
  modes: readonly AgentMode[],
  minimum = 3,
  allowed?: (modeId: string) => boolean,
  requireMode = minimum === 4,
  enforceSavedMinimum = minimum === 4,
): string | undefined {
  if (
    savedModeId &&
    modes.some((mode) => mode.id === savedModeId) &&
    (!enforceSavedMinimum || requestedTier(savedModeId, modes) >= minimum) &&
    (!allowed || allowed(savedModeId))
  )
    return savedModeId;
  const candidates = modes
    .map((mode) => ({ id: mode.id, tier: requestedTier(mode.id, [mode]) }))
    .filter((mode) => mode.tier >= minimum && (!allowed || allowed(mode.id)));
  if (candidates.length > 0)
    return candidates.reduce((best, mode) => (mode.tier < best.tier ? mode : best)).id;
  // A planning creator must have a verified restricted mode. Owner creation
  // keeps the provider's ordinary default when there is no safe mapping.
  if (requireMode) throw new AgentModeEscalationError(savedModeId ?? "provider default");
  return undefined;
}

function inheritRoutingModeCeiling(
  routing: RoutingEnrollment | undefined,
  creator: ManagedAgent | null,
  manager: AgentManager,
  creatorId = creator?.id,
): RoutingEnrollment | undefined {
  if (!routing || !creatorId) return routing;
  const state = creator ? modeStateOfAgent(creator) : null;
  const ceiling = Math.max(
    routing.modeCeiling ?? 1,
    manager.getRoutingModeCeiling(creatorId) ?? 1,
    isPlanningCreator(state) ? 4 : state ? callerCeiling(state) : 1,
  );
  return ceiling > 1 ? { ...routing, modeCeiling: ceiling } : routing;
}

function isPlanningCreator(creator: ReturnType<typeof modeStateOfAgent> | null): boolean {
  const id = creator?.currentModeId;
  return (
    !!id &&
    (modeRestrictiveness({ id }) === 4 ||
      creator?.modes?.some((mode) => mode.id === id && mode.colorTier === "planning") === true)
  );
}

function creatorMayUseRoutingMode(
  manager: AgentManager,
  actor: ModeChangeActor,
  provider: string,
  modeId: string,
  modes: readonly AgentMode[],
): boolean {
  // Picking a mode for the creator never reuses its own mode name on another provider: that
  // mode is a different one there. A person asking for it explicitly is ranked by tier instead.
  if (actor.kind === "agent") {
    const creator = manager.getAgent(actor.callerAgentId);
    const creatorModeId = creator ? modeStateOfAgent(creator).currentModeId : null;
    if (creator && creator.provider !== provider && creatorModeId === modeId) return false;
  }
  try {
    assertActorMayCreateWith({
      actor,
      lookup: manager,
      provider,
      modeId,
      modes,
    });
    return true;
  } catch (error) {
    if (error instanceof AgentModeEscalationError) return false;
    throw error;
  }
}

function mergeMcpProviderOptions(input: CreateAgentFromMcpInput): ProviderOptions | undefined {
  if (!input.providerOptions) return input.config?.providerOptions;
  return { ...input.config?.providerOptions, ...input.providerOptions };
}

function buildMcpSessionConfig(params: {
  input: CreateAgentFromMcpInput;
  resolvedProviderModel: ResolvedProviderModel;
  provider: string;
  resolvedCwd: string;
  trimmedPrompt: string;
  resolvedMode?: string;
  resolvedProviderOptions?: ProviderOptions;
}): AgentSessionConfig {
  const passthroughConfig = params.input.config;
  const { provisionalTitle } = resolveCreateAgentTitles({
    configTitle: passthroughConfig?.title ?? params.input.title,
    initialPrompt: params.trimmedPrompt,
  });
  const providerOptions = params.resolvedProviderOptions ?? mergeMcpProviderOptions(params.input);
  const config: AgentSessionConfig = {
    ...passthroughConfig,
    provider: params.provider,
    cwd: params.resolvedCwd,
    modeId: params.resolvedMode ?? passthroughConfig?.modeId,
    model: params.resolvedProviderModel.model ?? passthroughConfig?.model,
    thinkingOptionId: params.input.thinking ?? passthroughConfig?.thinkingOptionId,
    internal: params.input.internal ?? passthroughConfig?.internal,
  };
  if (provisionalTitle) {
    config.title = provisionalTitle;
  }
  if (providerOptions) {
    config.providerOptions = providerOptions;
  }
  return config;
}

async function ensureWorkspaceForMcpCreate(
  dependencies: CreateAgentCommandDependencies,
  cwd: string,
  initialPrompt: string,
  workspaceIntent: McpWorkspaceIntent,
): Promise<string | undefined> {
  if (!dependencies.ensureWorkspaceForCreate) {
    return undefined;
  }
  return dependencies.ensureWorkspaceForCreate(cwd, { prompt: initialPrompt }, workspaceIntent);
}

async function sendInitialPrompt(
  dependencies: CreateAgentCommandDependencies,
  resolved: ResolvedCreateAgent,
  snapshot: ManagedAgent,
): Promise<{ started: boolean; liveSnapshot: ManagedAgent; error?: unknown }> {
  try {
    const prompt = resolved.prompt;
    if (prompt === undefined) {
      return { started: false, liveSnapshot: snapshot };
    }
    // COMPAT(agentLimit): past the agent limit, the first prompt waits in the new chat's queue.
    const held = await dependencies.agentManager.holdInitialPrompt?.({
      agentId: snapshot.id,
      prompt,
      uploadedImages: resolved.uploadedImages,
      source: resolved.source,
      runOptions: resolved.runOptions,
    });
    if (held) return { started: true, liveSnapshot: snapshot };
    const liveSnapshot = await startCreatedAgentInitialPrompt({
      agentStorage: dependencies.agentStorage,
      agentManager: dependencies.agentManager,
      agentId: snapshot.id,
      snapshot,
      prompt,
      ...(resolved.uploadedImages ? { uploadedImages: resolved.uploadedImages } : {}),
      source: resolved.source,
      runOptions: resolved.runOptions,
      logger: resolved.promptLogger ?? dependencies.logger,
    });
    return { started: true, liveSnapshot };
  } catch (error) {
    if (resolved.promptFailure === "throw") {
      throw error;
    }
    if (resolved.promptFailure === "return-error") {
      return {
        started: false,
        liveSnapshot: dependencies.agentManager.getAgent(snapshot.id) ?? snapshot,
        error,
      };
    }
    dependencies.logger.error({ err: error, agentId: snapshot.id }, "Failed to run initial prompt");
    return { started: false, liveSnapshot: snapshot };
  }
}

function requireParentAgent(agentManager: AgentManager, parentAgentId: string): ManagedAgent {
  const parentAgent = agentManager.getAgent(parentAgentId);
  if (!parentAgent) {
    throw new Error(`Parent agent ${parentAgentId} not found`);
  }
  return parentAgent;
}

function resolveChildAgentCwd(params: {
  parentCwd: string;
  requestedCwd?: string;
  lockedCwd?: string;
  allowCustomCwd: boolean;
}): string {
  const lockedCwd = params.lockedCwd?.trim();
  if (lockedCwd) {
    return expandUserPath(lockedCwd);
  }

  const requestedCwd = params.requestedCwd?.trim();
  if (!requestedCwd || !params.allowCustomCwd) {
    return params.parentCwd;
  }

  return resolvePathFromBase(params.parentCwd, requestedCwd);
}

interface CreateMcpWorktreeOptions {
  input: CreatePaseoWorktreeInput;
  createPaseoWorktree: CreateAmbleWorktreeWorkflowFn | undefined;
}

async function createMcpWorktree(
  options: CreateMcpWorktreeOptions,
): Promise<CreateAmbleWorktreeWorkflowResult> {
  try {
    if (!options.createPaseoWorktree) {
      throw new Error("Amble worktree service is not configured");
    }
    return await options.createPaseoWorktree(options.input);
  } catch (error) {
    throw toWorktreeRequestError(error);
  }
}

async function resolveMcpCwd(params: {
  dependencies: CreateAgentCommandDependencies;
  cwd: string;
  initialPrompt: string;
  workspaceIntent: McpWorkspaceIntent;
  worktree: CreateAgentFromMcpInput["worktree"];
}): Promise<{
  resolvedCwd: string;
  createdWorkspaceId?: string;
  createdWorktree?: CreateAmbleWorktreeWorkflowResult;
}> {
  const { dependencies, worktree } = params;
  if (!worktree) {
    return { resolvedCwd: params.cwd };
  }
  const shouldCreateWorktree = Boolean(
    worktree.worktreeName || worktree.refName || worktree.action || worktree.githubPrNumber,
  );
  if (!shouldCreateWorktree) {
    return { resolvedCwd: params.cwd };
  }
  if (
    worktree.worktreeName &&
    !worktree.baseBranch &&
    !worktree.refName &&
    !worktree.action &&
    worktree.githubPrNumber === undefined
  ) {
    throw new Error("baseBranch is required when creating a worktree");
  }
  const createdWorktree = await createMcpWorktree({
    input: {
      cwd: params.cwd,
      ...params.workspaceIntent,
      worktreeSlug: worktree.worktreeName,
      branchName: worktree.branchName,
      refName: worktree.refName,
      baseBranch: worktree.baseBranch,
      action: worktree.action,
      githubPrNumber: worktree.githubPrNumber,
      firstAgentContext: { prompt: params.initialPrompt },

      paseoHome: dependencies.paseoHome,
      worktreesRoot: dependencies.worktreesRoot,
    },
    createPaseoWorktree: dependencies.createPaseoWorktree,
  });
  return {
    resolvedCwd: createdWorktree.workspace.cwd,
    createdWorkspaceId: createdWorktree.workspace.workspaceId,
    createdWorktree,
  };
}

function requireAgentSubscriptions(
  dependencies: CreateAgentCommandDependencies,
): AgentSubscriptions {
  if (!dependencies.agentSubscriptions) throw new Error("Agent subscriptions are not configured");
  return dependencies.agentSubscriptions;
}
