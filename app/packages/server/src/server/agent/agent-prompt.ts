// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";
import type { OwnerConnectionActor } from "../../features/pairing/owner-connection-authority/index.js";
import {
  shouldDispatchAgentAssist,
  dispatchAgentAssist,
  type AssistDispatchResult,
} from "../../features/queueing/side-questions/index.js";
import {
  AgentModeEscalationError,
  promptSourceAgentId,
  type ModeChangeActor,
} from "../../features/agent-session/agent-mode-guard/index.js";
import { resolveAgentTitle } from "./agent-projections.js";
import {
  prepareAgentMessage,
  type AgentMessageDelivery,
  type AgentPromptSource,
} from "./agent-messages/index.js";
import {
  directQueueContent,
  type AgentMessageReceipt,
  type DirectSendResult,
} from "./agent-messages/delivery.js";
import type { Logger } from "pino";
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import { AGENT_MULTITASK_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

import type { UploadedImage } from "@getpaseo/protocol/agent-types";
import type { AgentPromptInput, AgentRunOptions, AgentSessionConfig } from "./agent-sdk-types.js";
import type {
  AgentInitializationAdmission,
  AgentManager,
  AgentPromptSubmissionOptions,
  ManagedAgent,
} from "./agent-manager.js";
import type {
  ActiveTurnBehavior,
  AgentAttachment,
  AgentMessageDisposition,
} from "@getpaseo/protocol/messages";
import { ForegroundPromptStart } from "./agent-run-state.js";
import type { AgentStorage } from "./agent-storage.js";
import { ensureAgentLoaded } from "./agent-loading.js";
import { isStaleProviderSessionError } from "./stale-provider-session-error.js";

export type AgentUnarchiveController = Pick<AgentManager, "notifyAgentState" | "unarchiveSnapshot">;

export type AgentRunController = Pick<
  AgentManager,
  | "getAgent"
  | "tryRunOutOfBand"
  | "hasInFlightRun"
  | "reloadStalePluginSession"
  | "replaceAgentRun"
  | "steerOrReplaceActiveTurn"
  | "streamAgent"
> & {
  reloadAgentSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: { initializationAdmission?: AgentInitializationAdmission },
  ): Promise<unknown>;
  /** Narrow run owners without Multitask keep their existing injected contract. */
  steerAgentRun?: AgentManager["steerAgentRun"];
};

export class AgentTurnBusyError extends Error {
  constructor(
    message: string,
    /** Why a steer could not join the turn, for the log. Never message text. */
    readonly reason?: string,
  ) {
    super(message);
  }
}

/** The turn a steer targeted ended or changed before the provider took the steer. */
export class AgentTurnChangedError extends Error {}

/** The agent's provider has no such session mode, so no retry can succeed. */
export class AgentModeUnavailableError extends Error {}

/** The provider took a queued prompt and then refused to start a turn with it. */
export class AgentTurnStartRejectedError extends Error {}

/** The wait for a turn start ran out. The provider may still start it. */
export class AgentTurnStartTimeoutError extends Error {
  override name = "AbortError";
  /** Set for a queued prompt, so delivery can settle the batch when the provider answers. */
  started?: Promise<void>;
}

export interface StartAgentRunOptions {
  idleOnly?: boolean;
  /** Skip plugin-reload lifecycle checks when caller already holds the agent lifecycle lock. */
  skipPluginReload?: boolean;
  admit?: () => boolean;
  /** Called after selecting the run, before consuming its events. */
  onDispatch?: (disposition: PromptDispatchDisposition) => void;
  replaceRunning?: boolean;
  activeTurnBehavior?: ActiveTurnBehavior;
  runOptions?: AgentRunOptions;
  /** Daemon timeline metadata for uploaded image attachments; never forwarded to providers. */
  uploadedImages?: readonly UploadedImage[];
  /** Per-message uploaded images for multi-row queued batches so images never leak across rows. */
  uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>;
  /** Ask the provider to deny permissions blocking this steer. */
  clearPendingPermissions?: boolean;
  /** Exclusive switch reservation token handed off from `switchAgentProvider` into `streamAgent`. */
  switchReservationToken?: string;
}

function toSubmissionOptions(
  runOptions: AgentRunOptions | undefined,
  uploadedImages: readonly UploadedImage[] | undefined,
  uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>,
): AgentPromptSubmissionOptions | undefined {
  const hasImages = Boolean(uploadedImages && uploadedImages.length > 0);
  const hasPerMessageImages = Boolean(
    uploadedImagesByMessageId && uploadedImagesByMessageId.size > 0,
  );
  if (!hasImages && !hasPerMessageImages) {
    return runOptions;
  }
  return {
    ...runOptions,
    ...(hasImages ? { uploadedImages } : {}),
    ...(hasPerMessageImages ? { uploadedImagesByMessageId } : {}),
  };
}

export type PromptDispatchDisposition = AgentMessageDisposition;

/** A dispatched prompt. A started turn carries its sender's start outcome. */
export type PromptDispatchResult =
  | { disposition: "turn_started"; started: Promise<void> }
  | { disposition: Exclude<PromptDispatchDisposition, "turn_started"> };

async function steerOrReplaceActiveRun(
  agentManager: AgentRunController,
  agentId: string,
  prompt: AgentPromptInput,
  options: StartAgentRunOptions | undefined,
  promptStart: ForegroundPromptStart,
): Promise<
  | { disposition: "steered" }
  | {
      disposition: "turn_started";
      iterator: AsyncGenerator<import("./agent-sdk-types.js").AgentStreamEvent>;
    }
  | null
> {
  if (options?.activeTurnBehavior !== "steer") {
    return null;
  }
  const submissionOptions = toSubmissionOptions(
    options.runOptions,
    options.uploadedImages,
    options.uploadedImagesByMessageId,
  );
  // Multitask steering is an amendment to the current turn, never permission
  // to replace it. Other modes retain their established dispatch behavior.
  if (options.runOptions?.taskMode === "multitask") {
    if (!agentManager.hasInFlightRun(agentId)) return null;
    if (agentManager.getAgent(agentId)?.pendingPermissions.size) {
      throw new Error(
        `${AGENT_MULTITASK_DIAGNOSTIC_CODES.INPUT_PENDING}: Answer the pending question or queue this message.`,
      );
    }
    const result = await agentManager.steerAgentRun?.(agentId, prompt, submissionOptions);
    if (result?.status === "accepted") return { disposition: "steered" };
    throw new Error(
      `${AGENT_MULTITASK_DIAGNOSTIC_CODES.STEER_UNAVAILABLE}: This provider cannot steer the running task. Queue this message or choose Interrupt.`,
    );
  }
  const steerOptions =
    submissionOptions || options.clearPendingPermissions || options.replaceRunning === false
      ? {
          ...submissionOptions,
          ...(options.clearPendingPermissions ? { clearPendingPermissions: true } : {}),
          ...(options.replaceRunning === false ? { allowReplace: false } : {}),
        }
      : undefined;
  const result = await agentManager.steerOrReplaceActiveTurn(
    agentId,
    prompt,
    steerOptions,
    promptStart,
  );
  if (result.status === "steered") {
    return { disposition: "steered" };
  }
  if (result.status === "busy") {
    throw new AgentTurnBusyError(`Agent ${agentId} is running`, result.reason);
  }
  if (result.status === "replaced") {
    return { disposition: "turn_started", iterator: result.iterator };
  }
  return null;
}

async function startOrReplaceRun(
  agentManager: AgentRunController,
  agentId: string,
  prompt: AgentPromptInput,
  options: StartAgentRunOptions | undefined,
  promptStart: ForegroundPromptStart,
): Promise<{
  iterator: AsyncGenerator<import("./agent-sdk-types.js").AgentStreamEvent>;
  replaced: boolean;
}> {
  const submissionOptions = toSubmissionOptions(
    options?.runOptions,
    options?.uploadedImages,
    options?.uploadedImagesByMessageId,
  );
  const replaced = Boolean(options?.replaceRunning && agentManager.hasInFlightRun(agentId));
  const iterator = replaced
    ? await agentManager.replaceAgentRun(agentId, prompt, submissionOptions, promptStart)
    : agentManager.streamAgent(agentId, prompt, submissionOptions, promptStart);
  return { iterator, replaced };
}

async function drainAgentRunIterator(
  iterator: AsyncGenerator<import("./agent-sdk-types.js").AgentStreamEvent>,
): Promise<void> {
  for await (const _ of iterator) {
    // Events are broadcast via AgentManager subscribers.
  }
}

function goalRequestSource(options?: AgentRunOptions, source?: AgentPromptSource): boolean {
  return options?.goalUserRequest ?? (!source && !options?.isRestartRecovery);
}

function withGoalRequestSource(options?: StartAgentRunOptions): StartAgentRunOptions {
  return {
    ...options,
    runOptions: { ...options?.runOptions, goalUserRequest: goalRequestSource(options?.runOptions) },
  };
}

/** Reload a stale provider session, carrying the run's initialization admission when it has one. */
async function reloadAgentSessionForRun(
  agentManager: AgentRunController,
  agentId: string,
  options: StartAgentRunOptions | undefined,
): Promise<void> {
  const admission = options?.runOptions?.initializationAdmission;
  if (admission) {
    await agentManager.reloadAgentSession(agentId, undefined, {
      initializationAdmission: admission,
    });
  } else {
    await agentManager.reloadAgentSession(agentId);
  }
}

async function startAgentRunWithPluginRecovery(
  agentManager: AgentRunController,
  agentId: string,
  prompt: AgentPromptInput,
  logger: Logger,
  options: StartAgentRunOptions | undefined,
  promptStart: ForegroundPromptStart,
): Promise<PromptDispatchResult> {
  if (options?.skipPluginReload) {
    return await startAgentRunInner(agentManager, agentId, prompt, logger, options, promptStart);
  }
  try {
    await agentManager.reloadStalePluginSession(agentId);
    return await startAgentRunInner(agentManager, agentId, prompt, logger, options, promptStart);
  } catch (error) {
    if (!isStaleProviderSessionError(error)) throw error;
    logger.info({ agentId, err: error }, "Provider session went stale; reopening from persistence");
    // The live session belongs to a retired plugin runtime. Reload swaps in a
    // fresh session on the current runtime while preserving history and labels.
    await reloadAgentSessionForRun(agentManager, agentId, options);
    return await startAgentRunInner(agentManager, agentId, prompt, logger, options, promptStart);
  }
}

export async function startAgentRun(
  agentManager: AgentRunController,
  agentId: string,
  prompt: AgentPromptInput,
  logger: Logger,
  options?: StartAgentRunOptions,
): Promise<PromptDispatchResult> {
  options = withGoalRequestSource(options);
  const snapshot = agentManager.getAgent(agentId);
  logger.trace(
    {
      agentId,
      provider: snapshot?.provider,
      providerSessionId: snapshot?.persistence?.sessionId ?? undefined,
      turnId: snapshot?.activeForegroundTurnId ?? undefined,
      promptType: typeof prompt === "string" ? "string" : "structured",
      hasRunOptions: Boolean(options?.runOptions),
      replaceRunning: Boolean(options?.replaceRunning),
    },
    "agent.session.start_stream.request",
  );
  // Out-of-band commands (e.g. /goal pause) must run WITHOUT canceling an
  // in-flight turn — replaceAgentRun would interrupt the running turn. The
  // intercept lives at this layer so it covers every prompt entrypoint.
  const admit = options?.admit;
  const admitCommand = admit
    ? () => {
        if (!admit()) throw new Error("Queued agent message was withdrawn");
      }
    : undefined;
  if (
    await agentManager.tryRunOutOfBand(
      agentId,
      prompt,
      toSubmissionOptions(options?.runOptions, options?.uploadedImages),
      admitCommand,
    )
  ) {
    options?.onDispatch?.("out_of_band");
    return { disposition: "out_of_band" };
  }
  const promptStart = new ForegroundPromptStart(agentId, admit, options?.switchReservationToken);
  try {
    return await startAgentRunWithPluginRecovery(
      agentManager,
      agentId,
      prompt,
      logger,
      options,
      promptStart,
    );
  } catch (error) {
    promptStart.end();
    throw error;
  }
}

async function startAgentRunInner(
  agentManager: AgentRunController,
  agentId: string,
  prompt: AgentPromptInput,
  logger: Logger,
  options: StartAgentRunOptions | undefined,
  promptStart: ForegroundPromptStart,
): Promise<PromptDispatchResult> {
  const snapshot = agentManager.getAgent(agentId);
  const steered = options?.idleOnly
    ? null
    : await steerOrReplaceActiveRun(agentManager, agentId, prompt, options, promptStart);
  if (
    options?.idleOnly &&
    agentManager.hasInFlightRun(agentId, {
      ignoreSwitchReservationToken: options.switchReservationToken,
    })
  ) {
    throw new AgentTurnBusyError(`Agent ${agentId} is running`);
  }
  if (steered?.disposition === "steered") {
    options?.onDispatch?.("steered");
    return steered;
  }
  const { iterator, replaced } = steered
    ? { iterator: steered.iterator, replaced: true }
    : await startOrReplaceRun(agentManager, agentId, prompt, options, promptStart);
  logger.trace(
    {
      agentId,
      provider: snapshot?.provider,
      providerSessionId: snapshot?.persistence?.sessionId ?? undefined,
      shouldReplace: replaced,
    },
    "agent.session.start_stream.iterator_returned",
  );
  options?.onDispatch?.("turn_started");
  void (async () => {
    try {
      try {
        await drainAgentRunIterator(iterator);
      } catch (error) {
        if (!isStaleProviderSessionError(error)) throw error;
        logger.info(
          { agentId, err: error },
          "Provider session went stale; reopening from persistence",
        );
        await reloadAgentSessionForRun(agentManager, agentId, options);
        const retry = await startOrReplaceRun(agentManager, agentId, prompt, options, promptStart);
        await drainAgentRunIterator(retry.iterator);
      }
      logger.trace(
        {
          agentId,
          provider: snapshot?.provider,
          providerSessionId: snapshot?.persistence?.sessionId ?? undefined,
        },
        "agent.session.iterator.drained",
      );
    } catch (error) {
      logger.trace(
        {
          agentId,
          provider: snapshot?.provider,
          providerSessionId: snapshot?.persistence?.sessionId ?? undefined,
          err: error,
        },
        "agent.session.iterator.error",
      );
      logger.error({ err: error, agentId }, "Agent stream failed");
    } finally {
      promptStart.end();
    }
  })();
  return { disposition: "turn_started", started: promptStart.started };
}

/**
 * Clear the archived flag from a stored agent record.
 * Shared across Session (app/WS), MCP, and CLI so every surface that acts on
 * an archived agent unarchives it the same way.
 */
export async function unarchiveAgentState(
  _agentStorage: AgentStorage,
  agentManager: AgentUnarchiveController,
  agentId: string,
  updates?: { workspaceId?: string; labels?: Record<string, string | null> },
): Promise<boolean> {
  const unarchived = await agentManager.unarchiveSnapshot(agentId, updates);
  if (!unarchived) return false;
  agentManager.notifyAgentState(agentId);
  return true;
}

export interface SendPromptToAgentParams {
  /** Host-only request lifetime for ephemeral side questions. */
  signal?: AbortSignal;
  idleOnly?: boolean;
  admit?: StartAgentRunOptions["admit"];
  /** Awaited after the agent is loaded and its mode is set, before the prompt is handed to a run. */
  beforeDispatch?: () => Promise<void>;
  onDispatch?: StartAgentRunOptions["onDispatch"];
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  agentId: string;
  /** Prompt to dispatch to the provider (may include image blocks or wrapped text). */
  prompt: AgentPromptInput;
  /** Daemon timeline metadata for uploaded image attachments; never forwarded to providers. */
  uploadedImages?: readonly UploadedImage[];
  /** Per-message uploaded images for multi-row queued batches so images never leak across rows. */
  uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>;
  source?: AgentPromptSource;
  /** Authenticated Owner connection that carries this send; never set for agent callers. */
  ownerActor?: OwnerConnectionActor;
  messageId?: string;
  activeTurnBehavior?: ActiveTurnBehavior;
  /** See {@link AgentRunOptions.taskMode}. */
  taskMode?: PromptTaskMode;
  /** Override whether an active turn that cannot steer may be interrupted/replaced. */
  replaceRunning?: boolean;
  runOptions?: AgentRunOptions;
  /** Optional mode to set on the agent before the run starts. */
  sessionMode?: string;
  /** Who asks for `sessionMode`: an agent caller is held to its own tier. Required with it. */
  modeActor?: ModeChangeActor;
  /**
   * Default true. When false, archived agents are skipped instead of being
   * unarchived. Use false for system-injected prompts (chat mentions,
   * schedule fires, notify-on-finish).
   */
  unarchive?: boolean;
  /** See {@link StartAgentRunOptions.clearPendingPermissions}. */
  clearPendingPermissions?: boolean;
  logger: Logger;
}

/** A prompt that does not wait its turn. */
export interface SendDirectPromptParams extends SendPromptToAgentParams {
  agentMessages: Pick<AgentMessageDelivery, "sendDirect" | "enqueue" | "keepSender">;
  /** Raw message text when the caller has it, used if queueing behind a boundary. */
  text?: string;
  /** Raw message attachments when the caller has them, used if queueing behind a boundary. */
  attachments?: readonly AgentAttachment[];
  /** The sender's identity for retries of `messageId` when queued behind a boundary. */
  fingerprint?: string;
  /** Resumes a turn the daemon's restart cut off, so queued messages stay behind it. */
  resumesTurn?: boolean;
}

export type SendDirectPromptResult = DirectSendResult<PromptDispatchResult>;

export interface StartCreatedAgentInitialPromptParams {
  agentStorage: Pick<AgentStorage, "get">;
  agentManager: AgentManager;
  agentId: string;
  snapshot?: ManagedAgent;
  prompt: AgentPromptInput | null;
  uploadedImages?: readonly UploadedImage[];
  source?: AgentPromptSource;
  ownerActor?: OwnerConnectionActor;
  runOptions?: AgentRunOptions;
  logger: Logger;
}

/**
 * Outer bound on a run reaching "started" after dispatch.
 * Leave time for preparation and Codex's 90-second turn/start request.
 * DaemonClient.sendAgentMessage waits longer so it can receive this error.
 */
const AGENT_RUN_START_TIMEOUT_MS = 120_000;

export async function waitForAgentRunStartWithTimeout(
  agentManager: Pick<AgentManager, "getAgent">,
  agentId: string,
  started: Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const provider = agentManager.getAgent(agentId)?.provider ?? "provider";
  const startAbort = new AbortController();
  const startTimeout = setTimeout(
    () =>
      startAbort.abort(
        new AgentTurnStartTimeoutError(
          `${provider} run did not start within ${AGENT_RUN_START_TIMEOUT_MS / 1000} seconds (phase: run start)`,
        ),
      ),
    AGENT_RUN_START_TIMEOUT_MS,
  );

  const abortSignal = signal ? AbortSignal.any([startAbort.signal, signal]) : startAbort.signal;
  let onAbort: (() => void) | null = null;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () =>
      reject(
        startAbort.signal.aborted
          ? startAbort.signal.reason
          : createStartAbortError(abortSignal.reason),
      );
    if (abortSignal.aborted) onAbort();
    else abortSignal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([started, aborted]);
  } finally {
    clearTimeout(startTimeout);
    if (onAbort) abortSignal.removeEventListener("abort", onAbort);
  }
}

/**
 * The start wait for a queued prompt. A refused start means the prompt was not delivered; a
 * timed out one stays an abort, since the provider may still run it.
 */
export async function waitForQueuedRunStart(
  agentManager: Pick<AgentManager, "getAgent">,
  agentId: string,
  started: Promise<void>,
): Promise<void> {
  try {
    await waitForAgentRunStartWithTimeout(agentManager, agentId, started);
  } catch (error) {
    if (error instanceof AgentTurnStartTimeoutError) error.started = started;
    if (!(error instanceof Error) || error.name === "AbortError") throw error;
    throw new AgentTurnStartRejectedError(error.message, { cause: error });
  }
}

function createStartAbortError(reason: unknown): Error {
  let message = "wait_for_agent_start aborted";
  if (typeof reason === "string") message = reason;
  else if (reason instanceof Error) message = reason.message;
  return Object.assign(new Error(message), { name: "AbortError" });
}

export async function resolveLocalSenderTitle(
  agentId: string,
  manager: Pick<AgentManager, "getAgent">,
  storage: Pick<AgentStorage, "get">,
): Promise<string | undefined> {
  return (
    resolveAgentTitle(await storage.get(agentId), manager.getAgent(agentId))?.trim() || undefined
  );
}

async function resolvePromptSource(
  source: AgentPromptSource | undefined,
  manager: Pick<AgentManager, "getAgent">,
  storage: Pick<AgentStorage, "get">,
): Promise<AgentPromptSource | undefined> {
  if (!source || source.kind === "change-request-update" || source.title) return source;
  const title = await resolveLocalSenderTitle(source.agentId, manager, storage);
  return title ? { ...source, title } : source;
}

/**
 * Full send-prompt orchestration: (optional unarchive) → load → (optional
 * mode change) → start run.
 *
 * Every surface that sends a prompt to an agent (Session/WS, MCP, CLI-through-MCP,
 * chat mentions, notify-on-finish) MUST go through this so behavior can never
 * drift between them.
 *
 * The prompt does not wait in the agent's message queue and does not sweep queued messages:
 * existing queued items stay in the queue until the turn settles or are explicitly promoted.
 *
 * When `unarchive` is false and the agent is archived, the call is a silent
 * no-op (returns the normal turn-start disposition) — the agent is not run.
 */
export async function sendPromptToAgent(
  params: SendDirectPromptParams,
): Promise<AssistDispatchResult | SendDirectPromptResult> {
  if (!shouldDispatchAgentAssist(params))
    return sendPromptWithDelivery(params, params.activeTurnBehavior);
  const assist = await dispatchAgentAssist(params, {
    queue: (assertAuthority) => queueBehindTurn(params, assertAuthority),
  });
  if (assist.handled) return assist.result;
  return sendPromptWithDelivery(params, assist.activeTurnBehavior);
}

/** The `/busy queue` path: saved on disk before it is answered, then sent after the turn. */
async function queueBehindTurn(
  params: SendDirectPromptParams,
  assertAuthority: () => Promise<void>,
): Promise<AgentMessageReceipt> {
  // A Manager turn is admitted against the sender's own connection, which may be gone by then.
  if (params.taskMode === "manager") {
    throw new Error("Manager mode cannot be queued. Send it now, or choose Interrupt or Steer.");
  }
  const messageId = params.messageId ?? randomUUID();
  await keepSender(params, messageId, assertAuthority);
  return params.agentMessages.enqueue({
    recipientId: params.agentId,
    messageId,
    source: await resolvePromptSource(params.source, params.agentManager, params.agentStorage),
    ...directQueueContent(params),
    fingerprint: params.fingerprint,
    routingEntryBlocked: params.runOptions?.routingEntryBlocked,
    unarchive: params.unarchive,
    onDispatch: params.onDispatch,
    activeTurnBehavior: "queue",
  });
}

async function keepSender(
  params: SendDirectPromptParams,
  messageId: string,
  assertAuthority: () => Promise<void>,
): Promise<void> {
  // The queue supplies the id and the attachments; image checks here end with this request.
  const {
    clientMessageId: _id,
    submittedAttachments: _files,
    imageValidationSignal: _validation,
    imageInputOwnershipSignal: _ownership,
    ...runOptions
  } = params.runOptions ?? {};
  const sourceAgentId = promptSourceAgentId(params.source);
  await params.agentMessages.keepSender?.(
    params.agentId,
    messageId,
    {
      ...(sourceAgentId ? { sourceAgentId } : {}),
      ...(runOptions.restartPrincipalId ? { principalId: runOptions.restartPrincipalId } : {}),
      ...(runOptions.reasoningSummary ? { reasoningSummary: runOptions.reasoningSummary } : {}),
      ...(params.taskMode ? { taskMode: params.taskMode } : {}),
    },
    () => ({
      ...runOptions,
      ...(params.taskMode ? { taskMode: params.taskMode } : {}),
      goalUserRequest:
        runOptions.goalUserRequest ?? (!params.source && !runOptions.isRestartRecovery),
      assertAdmissionCurrent: assertAuthority,
    }),
  );
}

async function sendPromptWithDelivery(
  params: SendDirectPromptParams,
  activeTurnBehavior?: ActiveTurnBehavior,
): Promise<SendDirectPromptResult> {
  const assertMessageAuthority = messageAuthorityCheck(params);
  await assertMessageAuthority?.();
  const { agentMessages, source, messageId, text, attachments, fingerprint, resumesTurn, ...send } =
    params;
  return agentMessages.sendDirect(
    {
      recipientId: params.agentId,
      prompt: params.prompt,
      text,
      attachments,
      uploadedImages: params.uploadedImages,
      source: await resolvePromptSource(source, params.agentManager, params.agentStorage),
      messageId,
      sessionMode: params.sessionMode,
      routingEntryBlocked: params.runOptions?.routingEntryBlocked,
      modeActor: params.modeActor,
      activeTurnBehavior: params.activeTurnBehavior === "steer" ? "steer" : "interrupt",
      clearPendingPermissions: params.clearPendingPermissions,
      fingerprint,
      unarchive: params.unarchive,
      onDispatch: params.onDispatch,
      resumesTurn,
    },
    (joined) =>
      sendPreparedPromptToAgent({
        ...send,
        activeTurnBehavior,
        prompt: joined.prompt,
        uploadedImages: joined.uploadedImages,
        sessionMode: joined.sessionMode,
        modeActor: joined.modeActor,
        unarchive: joined.unarchive,
        runOptions: {
          ...send.runOptions,
          routingEntryBlocked: joined.routingEntryBlocked,
          goalUserRequest: goalRequestSource(send.runOptions, source),
          // Queued text riding along may not be the person's.
          ...(send.taskMode ? { taskMode: send.taskMode } : {}),
          ...(assertMessageAuthority ? { assertAdmissionCurrent: assertMessageAuthority } : {}),
          ...(joined.messageId ? { clientMessageId: joined.messageId } : {}),
        },
      }),
  );
}

/**
 * The check a message from another agent (or the Owner's connection) must pass, run again at
 * every host admission point of the resulting run. Absent when the send names no sender.
 */
function messageAuthorityCheck(params: {
  agentManager: Partial<Pick<AgentManager, "authorizeAgentMessage">>;
  agentId: string;
  source?: AgentPromptSource;
  ownerActor?: OwnerConnectionActor;
  runOptions?: AgentRunOptions;
}): (() => Promise<void>) | undefined {
  const sourceAgentId = promptSourceAgentId(params.source);
  if (!sourceAgentId) return params.runOptions?.assertAdmissionCurrent;
  return async () => {
    await params.runOptions?.assertAdmissionCurrent?.();
    await params.agentManager.authorizeAgentMessage?.(
      sourceAgentId,
      params.agentId,
      params.ownerActor,
    );
  };
}

/** Dispatch daemon-prepared context without reclassifying it as human input. */
export async function sendPreparedPromptToAgent(
  params: Omit<SendPromptToAgentParams, "source" | "messageId">,
): Promise<PromptDispatchResult> {
  const unarchive = params.unarchive ?? true;

  const record = await params.agentStorage.get(params.agentId);
  let archivedAtToRestore: string | null = null;
  if (record?.archivedAt) {
    if (!unarchive) {
      return { disposition: "turn_started", started: Promise.resolve() };
    }
    if (await unarchiveAgentState(params.agentStorage, params.agentManager, params.agentId)) {
      archivedAtToRestore = record.archivedAt;
    }
  }

  try {
    await ensureAgentLoaded(params.agentId, {
      agentManager: params.agentManager,
      agentStorage: params.agentStorage,
      initializationAdmission: params.runOptions?.initializationAdmission,
      logger: params.logger,
    });
  } catch (error) {
    // A send that could not load the agent leaves it where it was: still archived.
    // Concurrent sends share this load, so none of them holds a live session.
    if (archivedAtToRestore) {
      await params.agentManager.archiveSnapshot(params.agentId, archivedAtToRestore);
    }
    throw error;
  }

  if (params.idleOnly && params.agentManager.hasInFlightRun(params.agentId)) {
    throw new AgentTurnBusyError(`Agent ${params.agentId} is running`);
  }
  if (
    params.taskMode === "multitask" &&
    params.activeTurnBehavior === "steer" &&
    params.agentManager.getAgent(params.agentId)?.pendingPermissions.size
  ) {
    throw new Error(
      `${AGENT_MULTITASK_DIAGNOSTIC_CODES.INPUT_PENDING}: Answer the pending question or queue this message.`,
    );
  }
  if (params.sessionMode) {
    // Fails closed: a prompt that changes the mode must say who is asking.
    if (!params.modeActor) throw new AgentModeEscalationError(params.sessionMode);
    try {
      await params.agentManager.setAgentMode(params.agentId, params.sessionMode, params.modeActor);
    } catch (error) {
      // The provider refused the mode. If the session does not list it, no retry can succeed.
      params.agentManager.assertModeAvailable(params.agentId, params.sessionMode);
      throw error;
    }
  }

  await params.beforeDispatch?.();
  if (!params.idleOnly && params.admit?.() === false) {
    throw new Error("Queued agent message was withdrawn");
  }
  return await startAgentRun(params.agentManager, params.agentId, params.prompt, params.logger, {
    replaceRunning: params.replaceRunning ?? !params.idleOnly,
    idleOnly: params.idleOnly,
    admit: params.admit,
    onDispatch: params.onDispatch,
    activeTurnBehavior: params.activeTurnBehavior,
    clearPendingPermissions: params.clearPendingPermissions,
    runOptions: params.runOptions,
    uploadedImages: params.uploadedImages,
    uploadedImagesByMessageId: params.uploadedImagesByMessageId,
  });
}

export async function startCreatedAgentInitialPrompt(
  params: StartCreatedAgentInitialPromptParams,
): Promise<ManagedAgent> {
  const currentSnapshot = params.agentManager.getAgent(params.agentId) ?? params.snapshot ?? null;
  if (!currentSnapshot) {
    throw new Error(`Agent ${params.agentId} not found`);
  }

  if (params.prompt === null) {
    return currentSnapshot;
  }

  const assertMessageAuthority = messageAuthorityCheck(params);
  await assertMessageAuthority?.();
  const delivery = prepareAgentMessage(
    params.prompt,
    await resolvePromptSource(params.source, params.agentManager, params.agentStorage),
    params.runOptions?.clientMessageId,
  );
  const dispatchResult = await startAgentRun(
    params.agentManager,
    params.agentId,
    delivery.prompt,
    params.logger,
    {
      runOptions: {
        ...params.runOptions,
        goalUserRequest: goalRequestSource(params.runOptions, params.source),
        ...(assertMessageAuthority ? { assertAdmissionCurrent: assertMessageAuthority } : {}),
        clientMessageId: delivery.messageId,
      },
      uploadedImages: params.uploadedImages,
    },
  );

  if (dispatchResult.disposition === "turn_started") {
    await waitForAgentRunStartWithTimeout(
      params.agentManager,
      params.agentId,
      dispatchResult.started,
    );
  }

  const refreshedSnapshot = params.agentManager.getAgent(params.agentId) ?? params.snapshot ?? null;
  if (!refreshedSnapshot) {
    throw new Error(`Agent ${params.agentId} not found`);
  }
  return refreshedSnapshot;
}
