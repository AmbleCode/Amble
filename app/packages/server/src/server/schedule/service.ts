// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentOwner } from "../agent/agent-owner.js";
import {
  assertContextSource,
  mayHaveReadOutsideContent,
  runOutsideContent,
  withChainedResult,
} from "./context-from.js";
import {
  INTERNAL_ACTOR,
  assertScheduleWithinCeiling,
} from "../../features/agent-session/agent-mode-guard/index.js";
import {
  INTERRUPTED_SCHEDULE_RUN_ERROR,
  isSpentAutoRestart,
  scheduleBackgroundKind,
} from "../../features/routing/auto-restart/index.js";
import {
  reconcileReset,
  type ResolvedUsageReset,
} from "../../features/providers/usage-resets/index.js";
import {
  ScheduleBotsCoordinator,
  ScheduleDeferredError,
  isSkippedWindowRun,
  type ScheduleBotsWakeObserver,
  type ScheduleResponsibilityAdmission,
  type ScheduleResponsibilityLease,
  type SkippedScheduleWindow,
  assessSweeperHealth,
  recordSweep,
  type SweeperHeartbeatRecord,
} from "../../features/agent-session/bots/schedule-guard/index.js";
import { PersonPresence } from "../../features/agent-session/bots/morning-brief/presence.js";
import {
  BOT_RUN_TARGET_DELEGATED,
  BOT_RUN_TARGET_SKIPPED,
  isSkippedRunTargetRun,
  type BotRunTargetDecision,
  type BotRunTargetService,
} from "../../features/agent-session/bots/run-target/index.js";
export type {
  ScheduleBotsWakeObserver,
  ScheduleResponsibilityAdmission,
  ScheduleResponsibilityLease,
};
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { ModelRetirement } from "@getpaseo/protocol/model-retirement";
import { randomUUID } from "node:crypto";
import { buildTaskModePrompt, parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import type { AgentManager } from "../agent/agent-manager.js";
import type { AgentRunOptions, AgentSessionConfig } from "../agent/agent-sdk-types.js";
import type { AgentStorage } from "../agent/agent-storage.js";
import { curateAgentActivity } from "../agent/activity-curator.js";
import { ensureAgentLoaded } from "../agent/agent-loading.js";
import {
  startAgentRun,
  type AgentRunController,
  type StartAgentRunOptions,
} from "../agent/agent-prompt.js";
import { resolveCreateAgentTitles } from "../agent/create-agent-title.js";
import { type BoundCreateAgentCommand, formatProviderModel } from "../agent/create-agent/create.js";
import type { PersistedWorkspaceRecord } from "../workspace-registry.js";
import type { CreateAmbleWorktreeWorkflowResult } from "../worktree-session.js";
import { heartbeatTiming } from "../../features/events-and-schedules/heartbeat-timing/index.js";
import { InvalidScheduleIdError, ScheduleStore } from "./store.js";
import {
  asOutsideWork,
  isOutsideWork,
  outsideSteeringFor,
} from "../../features/safety/amble-permissions/index.js";
import type * as ChordsGuard from "../../features/agent-session/bots/schedule-guard/index.js";

export { InvalidScheduleIdError };
import { computeNextRunAt, validateScheduleCadence } from "./cron.js";
import {
  scheduleRunReceipt,
  type ScheduleRunReceipt,
  type ScheduleRunReceiptRetryResult,
} from "./run-receipts.js";
export type { ScheduleRunReceipt, ScheduleRunReceiptRetryResult } from "./run-receipts.js";
import {
  ScheduleLiveRunAttempt,
  scheduleRunClientMessageId,
  type AuthorizeScheduleRunCancellation,
} from "./live-run-cancellation.js";
export type {
  AuthorizeScheduleRunCancellation,
  ScheduleRunCancellationScope,
} from "./live-run-cancellation.js";
import { foldFeatureValues } from "../agent/option-controls.js";
import {
  buildScheduleSendDetails,
  buildScheduledNotification,
  buildScheduledPrompt,
  type ScheduleSendTrigger,
} from "./send-details.js";
import type {
  CreateScheduleInput,
  ScheduleExecutionResult,
  ScheduleRun,
  ScheduleRunPushOutcome,
  ScheduleRunOn,
  ScheduleTarget,
  StoredSchedule,
  UpdateScheduleInput,
  UpdateScheduleNewAgentConfig,
} from "@getpaseo/protocol/schedule/types";
import { CHECK_IN_NAME_PREFIX, isCheckInUnanswered } from "@getpaseo/protocol/schedule/check-in";
import type { FirstAgentContext, PromptTaskMode } from "@getpaseo/protocol/messages";

const SCHEDULE_TICK_INTERVAL_MS = 1000;
/** No completed sweep for this long, with schedules active, means scheduled work has stopped. */
const SWEEP_STALE_MS = 5 * 60_000;

/**
 * A run still `running` after this long outlived any turn a schedule can sensibly hold open. It is
 * recorded as failed so later fires are not skipped as overlapping forever. Generous on purpose:
 * long scheduled work is normal, a run that never ends is not.
 */
const DEFAULT_MAX_RUN_MS = 12 * 60 * 60 * 1000;
const SCHEDULE_RUN_TIMED_OUT_PREFIX = "SCHEDULE_RUN_TIMED_OUT";
const SCHEDULE_TURN_STOPPED_EARLY = "SCHEDULE_RUN_STOPPED_EARLY: The turn stopped early.";

/** `atReset` follows a chat's connection, so it needs that chat as its target. */
function assertCadenceTarget(cadence: StoredSchedule["cadence"], target: ScheduleTarget): void {
  if (cadence.type === "atReset" && target.type !== "agent")
    throw new Error("SCHEDULE_ATRESET_AGENT_TARGET_REQUIRED");
}

// A run failed because its target no longer exists: the agent was deleted or
// archived, or a new-agent cwd was removed. These are permanent, so the schedule
// is completed instead of retried until it burns down to its expiry.
export class ScheduleTargetGoneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleTargetGoneError";
  }
}

export class ScheduleNotFoundError extends Error {
  constructor(id: string) {
    super(`Schedule not found: ${id}`);
    this.name = "ScheduleNotFoundError";
  }
}

export class ScheduleStateConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleStateConflictError";
  }
}

export type ScheduleBusyCode = "SCHEDULE_TARGET_BUSY" | "SCHEDULE_RUN_IN_PROGRESS";

/**
 * A transient refusal: the saved task's conversation (or the task itself) is
 * busy. No run was recorded and no cursor moved, so the caller may retry.
 * External callers (webhooks) defer on it; Run now reports it immediately.
 */
export class ScheduleBusyError extends ScheduleStateConflictError {
  constructor(
    readonly code: ScheduleBusyCode,
    message: string,
  ) {
    super(message);
    this.name = "ScheduleBusyError";
  }
}

function targetBusyError(schedule: StoredSchedule): ScheduleBusyError {
  const subject =
    schedule.target.type === "agent" ? `Agent ${schedule.target.agentId}` : "The target";
  return new ScheduleBusyError(
    "SCHEDULE_TARGET_BUSY",
    `${subject} is busy with another turn (SCHEDULE_TARGET_BUSY); run again when it finishes`,
  );
}

function advanceNextRunAtPast(
  cadence: StoredSchedule["cadence"],
  nextRunAt: Date,
  now: Date,
): Date {
  if (isOneShotCadence(cadence)) return nextRunAt;
  let next = nextRunAt;
  while (next.getTime() <= now.getTime()) {
    next = computeNextRunAt(cadence, next);
  }
  return next;
}

/** `at` and `atReset` run once; every other cadence keeps producing occurrences. */
function isOneShotCadence(cadence: StoredSchedule["cadence"]): boolean {
  return cadence.type === "at" || cadence.type === "atReset";
}

function nextRunAfterSlot(
  schedule: StoredSchedule,
  scheduledFor: string | undefined,
  now: Date,
): string | null {
  // A final slot has no successor until its run limit is raised or cleared.
  let next: Date;
  if (schedule.nextRunAt) {
    next = new Date(schedule.nextRunAt);
  } else if (scheduledFor) {
    next = computeNextRunAt(schedule.cadence, new Date(scheduledFor));
  } else {
    return null;
  }
  return advanceNextRunAtPast(schedule.cadence, next, now).toISOString();
}

function trimOptionalName(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildScheduleFireBody(schedule: StoredSchedule, runId: string): string {
  const heading = schedule.name
    ? `Schedule "${schedule.name}" fired (id=${schedule.id}, run=${runId}).`
    : `Schedule fired (id=${schedule.id}, run=${runId}).`;
  return `${heading}\n${schedule.prompt}`;
}

function withCheckInAnswer(
  schedule: StoredSchedule,
  answered: boolean | undefined,
  now: Date,
): StoredSchedule {
  return answered ? { ...schedule, checkInAnsweredAt: now.toISOString() } : schedule;
}

function normalizePrompt(prompt: string, taskMode?: PromptTaskMode): string {
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new Error("Schedule prompt is required");
  }
  // COMPAT(scheduleTaskMode): retain executable guidance for older hosts until
  // at least 2027-04-02. Reuse the composer's framing and avoid nesting envelopes.
  return taskMode === undefined
    ? trimmed
    : buildTaskModePrompt({ text: parseTaskModePrompt(trimmed).text, mode: taskMode });
}

function scheduleRunOptions(schedule: StoredSchedule): AgentRunOptions | undefined {
  return schedule.taskMode === undefined ? undefined : { taskMode: schedule.taskMode };
}

export function applyNewAgentConfig(
  target: Extract<ScheduleTarget, { type: "new-agent" }>,
  patch: UpdateScheduleNewAgentConfig,
): Extract<ScheduleTarget, { type: "new-agent" }> {
  const config = { ...target.config };
  if (patch.provider !== undefined) {
    const trimmed = patch.provider.trim();
    if (!trimmed) {
      throw new Error("provider cannot be empty");
    }
    config.provider = trimmed;
  }
  if (patch.cwd !== undefined) {
    const trimmed = patch.cwd.trim();
    if (!trimmed) {
      throw new Error("cwd cannot be empty");
    }
    config.cwd = trimmed;
  }
  if (patch.model !== undefined) {
    const trimmed = patch.model?.trim();
    if (trimmed) {
      config.model = trimmed;
    } else {
      delete config.model;
    }
  }
  if (patch.modeId !== undefined) {
    const trimmed = patch.modeId?.trim();
    if (trimmed) {
      config.modeId = trimmed;
    } else {
      delete config.modeId;
    }
  }
  if (patch.modeCeiling !== undefined) {
    config.modeCeiling = Math.max(config.modeCeiling ?? 1, patch.modeCeiling);
  }
  if (patch.thinkingOptionId !== undefined) {
    const trimmed = patch.thinkingOptionId?.trim();
    if (trimmed) {
      config.thinkingOptionId = trimmed;
    } else {
      delete config.thinkingOptionId;
    }
  }
  if (patch.archiveOnFinish !== undefined) {
    config.archiveOnFinish = patch.archiveOnFinish;
  }
  if (patch.isolation !== undefined) {
    config.isolation = patch.isolation;
  }
  applyNewAgentRunOptions(config, patch);
  return { ...target, config };
}

// A null or blank value clears the stored option.
function applyNewAgentRunOptions(
  config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
  patch: UpdateScheduleNewAgentConfig,
): void {
  if (patch.title !== undefined) {
    const trimmed = patch.title?.trim();
    if (trimmed) {
      config.title = trimmed;
    } else {
      delete config.title;
    }
  }
  if (patch.systemPrompt !== undefined) {
    if (patch.systemPrompt?.trim()) {
      config.systemPrompt = patch.systemPrompt;
    } else {
      delete config.systemPrompt;
    }
  }
  if (patch.providerOptions !== undefined) {
    if (patch.providerOptions) {
      config.providerOptions = patch.providerOptions;
    } else {
      delete config.providerOptions;
    }
  }
  if (patch.featureValues !== undefined) {
    if (patch.featureValues) {
      config.featureValues = patch.featureValues;
    } else {
      delete config.featureValues;
    }
  }
}

function normalizeMaxRuns(value: number | null | undefined): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("maxRuns must be a positive integer");
  }
  return value;
}

/**
 * COMPAT(scheduleOverlap): added in 0.2.0. A recurring fire that lands while the same schedule's
 * previous run is still running is skipped and kept in run history as a `failed` entry with this
 * error prefix (the wire run status set cannot grow). It is not a run: it never counts toward
 * `maxRuns`, and no backlog is queued. There is no opt-out: no existing optional field carries it.
 */
const SKIPPED_OVERLAP_PREFIX = "SCHEDULE_OVERLAP_SKIPPED";
const OVERLAP_SKIP_REASON = "previous run still running";
const isSkippedOverlapRun = (run: ScheduleRun) =>
  run.status === "failed" && run.error?.startsWith(SKIPPED_OVERLAP_PREFIX) === true;

function countCompletedRuns(schedule: StoredSchedule): number {
  return schedule.runs.filter(
    (run) =>
      run.status !== "running" &&
      !isSkippedWindowRun(run) &&
      !isSkippedOverlapRun(run) &&
      !isSkippedRunTargetRun(run),
  ).length;
}

function isUnstartedSingleRunForExistingAgent(schedule: StoredSchedule): boolean {
  // Keep the sole unclaimed occurrence due; interrupted attempts already have history.
  return schedule.target.type === "agent" && schedule.maxRuns === 1 && schedule.runs.length === 0;
}

function shouldArchiveScheduleRunWorkspace(input: {
  agentId: string | null;
  archiveOnFinish?: boolean;
}): boolean {
  return input.agentId === null || (input.archiveOnFinish ?? true);
}

// A local run borrows an existing directory and never owns it, so archiving its
// run workspace must leave that directory untouched. Only a worktree run created
// its own directory.
function shouldRetainScheduleRunBackingDirectory(
  config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
): boolean {
  return (config.isolation ?? "local") === "local";
}

function shouldCompleteSchedule(schedule: StoredSchedule, now: Date): boolean {
  if (isOneShotCadence(schedule.cadence) && countCompletedRuns(schedule) > 0) return true;
  if (schedule.expiresAt && new Date(schedule.expiresAt).getTime() <= now.getTime()) {
    return true;
  }
  if (schedule.maxRuns == null) {
    return false;
  }
  return countCompletedRuns(schedule) >= schedule.maxRuns;
}

function assertExternalScheduleActive(schedule: StoredSchedule, now: Date): void {
  if (schedule.status !== "active" || shouldCompleteSchedule(schedule, now)) {
    throw new ScheduleStateConflictError(`Schedule ${schedule.id} does not admit external runs`);
  }
}

function requireSchedule(schedule: StoredSchedule | null, id: string): StoredSchedule {
  if (!schedule) {
    throw new ScheduleNotFoundError(id);
  }
  return schedule;
}

function completeSchedule(schedule: StoredSchedule, now: Date): StoredSchedule {
  return {
    ...schedule,
    status: "completed",
    nextRunAt: null,
    pausedAt: null,
    updatedAt: now.toISOString(),
  };
}

function mergeScheduleCadenceTimezone(
  current: StoredSchedule["cadence"],
  next: StoredSchedule["cadence"],
): StoredSchedule["cadence"] {
  if (
    current.type === "cron" &&
    next.type === "cron" &&
    next.timezone === undefined &&
    current.timezone !== undefined
  ) {
    return {
      ...next,
      timezone: current.timezone,
    };
  }
  return next;
}

// A repeated create that omits Archive on finish keeps the value saved on the
// schedule, so re-registering it does not undo a choice made in the app.
function mergeArchiveOnFinish(current: ScheduleTarget, next: ScheduleTarget): ScheduleTarget {
  if (
    current.type === "new-agent" &&
    next.type === "new-agent" &&
    next.config.archiveOnFinish === undefined &&
    current.config.archiveOnFinish !== undefined
  ) {
    return {
      ...next,
      config: { ...next.config, archiveOnFinish: current.config.archiveOnFinish },
    };
  }
  return next;
}

function buildRunOutput(params: {
  output: string | null;
  timelineText: string;
  finalText: string;
}): string | null {
  if (params.output && params.output.trim().length > 0) {
    return params.output;
  }
  if (params.finalText.trim().length > 0) {
    return params.finalText.trim();
  }
  if (params.timelineText.trim().length > 0) {
    return params.timelineText.trim();
  }
  return null;
}

/** What a run is given besides its prompt: another result to read, and the morning brief's choice. */
function runInputPatch(input: UpdateScheduleInput): Partial<StoredSchedule> {
  return {
    ...(input.contextFrom !== undefined ? { contextFrom: input.contextFrom ?? undefined } : {}),
    ...(input.briefOutsideText !== undefined
      ? { briefOutsideText: input.briefOutsideText || undefined }
      : {}),
    ...(input.briefLeftOut !== undefined
      ? { briefLeftOut: input.briefLeftOut.length ? input.briefLeftOut : undefined }
      : {}),
  };
}

type ScheduleAgentManager = Pick<
  AgentRunController,
  | "getAgent"
  | "reloadAgentSession"
  | "reloadStalePluginSession"
  | "tryRunOutOfBand"
  | "hasInFlightRun"
  | "replaceAgentRun"
  | "steerOrReplaceActiveTurn"
  | "streamAgent"
> &
  Pick<
    AgentManager,
    | "archiveAgent"
    | "createAgent"
    | "createAgentFromRecord"
    | "getRegisteredProviderIds"
    | "listAgents"
    | "resumeAgentFromPersistence"
    | "runAgent"
    | "waitForAgentEvent"
    | "waitForAgentClose"
    | "setDaemonBackgroundWork"
    | "removeDaemonBackgroundWork"
  > & {
    mayUseConnectedAccounts?: AgentManager["mayUseConnectedAccounts"];
    assertMaySpeakInto?: AgentManager["assertMaySpeakInto"];
    steerAgentRun?: AgentRunController["steerAgentRun"];
    getCurrentForegroundRun?: AgentManager["getCurrentForegroundRun"];
    /** Explicit versioned host capability; an older method ignores admission callbacks. */
    readonly supportsExpectedRunCancellationAdmission?: boolean;
    cancelAgentRunIfCurrent?: (
      agentId: string,
      expected: {
        clientMessageId: string;
        turnId?: string;
        assertAdmissionCurrent: () => Promise<void>;
        assertCurrent: () => void;
      },
    ) => ReturnType<AgentManager["cancelAgentRunIfCurrent"]>;
  };

export type ScheduleRunCancellationResult =
  | Awaited<ReturnType<AgentManager["cancelAgentRunIfCurrent"]>>
  | { status: "unavailable" };

class ScheduleRunCancellationNotCurrent extends Error {
  constructor() {
    super("SCHEDULE_RUN_CANCEL_NOT_CURRENT");
  }
}

interface ScheduleWorkspaceCreateInput {
  cwd: string;
  firstAgentContext: FirstAgentContext;
}

export interface ScheduleServiceOptions {
  paseoHome: string;
  logger: Logger;
  agentManager: ScheduleAgentManager;
  agentStorage: AgentStorage;
  createAgent: BoundCreateAgentCommand;
  createDirectoryWorkspace: (
    input: ScheduleWorkspaceCreateInput,
  ) => Promise<PersistedWorkspaceRecord>;
  createPaseoWorktreeWorkspace: (
    input: ScheduleWorkspaceCreateInput,
  ) => Promise<CreateAmbleWorktreeWorkflowResult>;
  /** "blocked" means the workspace stayed active (for example, it has uncommitted changes). */
  archiveWorkspace: (
    workspaceId: string,
    options?: { retainBackingDirectory?: boolean },
  ) => Promise<"archived" | "blocked" | void>;
  now?: () => Date;
  runner?: (schedule: StoredSchedule, runId: string) => Promise<ScheduleExecutionResult>;
  /** Authorize the original scope and deduplicate canonical notifications; never send a provider prompt. */
  recordRunReceipt?: (receipt: ScheduleRunReceipt) => Promise<void>;
  /** Asked before a due schedule is sent; false removes it unsent (Auto Restart). */
  admitDueRun?: (schedule: StoredSchedule) => Promise<boolean>;
  /**
   * The extra attachment an Auto Restart continuation carries when it fires: what was interrupted,
   * the reset it waited on, and the parent's unfinished children. Null for every other schedule.
   */
  continuationAttachment?: (
    schedule: StoredSchedule,
    scheduledFor: string | null,
  ) => Promise<AgentAttachment | null>;
  /**
   * Answers "when does this chat's connection have usage again?" for `atReset` schedules. Read-only:
   * it never contacts a provider. A tick that cannot resolve waits rather than firing early.
   */
  resolveReset?: (input: {
    connectionId: string;
    agentId: string;
  }) => Promise<ResolvedUsageReset | null>;
  /**
   * Answers whether a saved model has retired and what replaces it, from the provider catalogue.
   * A run whose saved model retired starts on the replacement instead of failing. Read-only.
   */
  resolveModelRetirement?: (provider: string, model: string) => Promise<ModelRetirement | null>;
  /** COMPAT(botRunTarget): per-run placement owner. Absent keeps every run on this computer. */
  runTarget?: BotRunTargetService;
  /**
   * Longest a scheduled run may stay `running` before it is recorded as failed and the schedule is
   * released for its next fire. Defaults to 12 hours; `Infinity` turns the limit off.
   */
  maxRunMilliseconds?: number;
}

/** Still active and, unless run by hand, due at `now`. */
function isRunTargetFireDue(schedule: StoredSchedule, now: Date, manual: boolean): boolean {
  if (schedule.status !== "active") return false;
  if (manual) return true;
  if (!schedule.nextRunAt) return false;
  return !(new Date(schedule.nextRunAt).getTime() > now.getTime());
}

/** False when the latest run was already skipped for this reason, so it is told only once. */
function isNewSkip(schedule: StoredSchedule, code: string): boolean {
  const last = schedule.runs[schedule.runs.length - 1];
  return !(
    last &&
    isSkippedRunTargetRun(last) &&
    last.error?.startsWith(`${BOT_RUN_TARGET_SKIPPED}:${code}`)
  );
}

function nextRunAtAfterFire(
  schedule: StoredSchedule,
  scheduledFor: string,
  now: Date,
): string | null {
  if (isOneShotCadence(schedule.cadence)) return null;
  return advanceNextRunAtPast(
    schedule.cadence,
    computeNextRunAt(schedule.cadence, new Date(scheduledFor)),
    now,
  ).toISOString();
}

function createDispatchReadiness() {
  let resolve!: () => void;
  const promise = new Promise<void>((ready) => {
    resolve = ready;
  });
  return { promise, resolve };
}

function scheduleSendTrigger(
  schedule: StoredSchedule,
  manual: boolean,
  eventContext: string | undefined,
): ScheduleSendTrigger {
  if (manual) return "manual";
  if (eventContext) return "event";
  return schedule.cadence.type === "atReset" ? "usage-reset" : "schedule";
}

/** What the unattended run stopped to ask for, so its record says more than "permission". */
function waitingFor(request: { title?: string; name: string }): string {
  const asked = (request.title || request.name).replace(/\s+/g, " ").trim().slice(0, 200);
  return asked ? `: ${asked}` : "";
}

export class ScheduleService {
  private readonly botsCoordinator: ScheduleBotsCoordinator;

  setResponsibilityAdmission(admission: ScheduleResponsibilityAdmission): void {
    this.botsCoordinator.setResponsibilityAdmission(admission);
  }

  /** Host-only exact-ID reservation, never the generic public schedule create/upsert route. */
  reserveResponsibilityWake(
    input: {
      id: string;
      requestDigest: string;
      agentId: string;
      at: string;
      /** COMPAT(botRunTarget): optional; absent is this computer. */
      runOn?: ScheduleRunOn;
      prompt: string;
    },
    assertCurrent: () => void,
  ): Promise<StoredSchedule> {
    return this.botsCoordinator.reserveResponsibilityWake(input, assertCurrent);
  }

  /**
   * The scheduled run the agent is currently executing, if any. The push sender
   * asks before sending an agent's finish notification so the run can record
   * what its notification came to.
   */
  scheduledPushTargetForAgent(agentId: string): { scheduleId: string; runId: string } | null {
    return this.scheduledPushTargets.get(agentId) ?? null;
  }

  /** Records what a scheduled run's push notification came to on the run itself. */
  async recordScheduledPushOutcome(
    target: { scheduleId: string; runId: string },
    outcome: ScheduleRunPushOutcome,
  ): Promise<void> {
    const reason = outcome.reason?.trim().slice(0, 128) || undefined;
    await this.store.update(target.scheduleId, (schedule) => {
      if (!schedule.runs.some((run) => run.id === target.runId)) return schedule;
      return {
        ...schedule,
        runs: schedule.runs.map((run) =>
          run.id === target.runId
            ? {
                ...run,
                pushOutcome: {
                  outcome: outcome.outcome,
                  ...(reason ? { reason } : {}),
                  at: this.now().toISOString(),
                },
              }
            : run,
        ),
      };
    });
  }

  /**
   * A due occurrence waits for an existing-agent conversation to finish rather
   * than interrupting it or recording a failed run. The cursor stays overdue
   * so one occurrence runs once the conversation is free.
   */
  private targetBusy(schedule: StoredSchedule): boolean {
    if (schedule.target.type !== "agent") return false;
    const agent = this.agentManager.getAgent?.(schedule.target.agentId);
    return Boolean(
      this.agentManager.hasInFlightRun?.(schedule.target.agentId) ||
      agent?.pendingPermissions.size ||
      agent?.lifecycle === "running",
    );
  }

  /** Trusted host composition; no schedule record can supply its own authority. */
  setBotAdmission(admission: (agentId: string) => Promise<"run" | "defer" | "ordinary">): void {
    this.botsCoordinator.setBotAdmission(admission);
  }

  /** Trusted host composition: whether the Owner has switched this agent's Bots off. */
  setBotsSwitchedOff(read: (agentId: string) => Promise<boolean>): void {
    this.botsSwitchedOff = read;
  }

  /**
   * COMPAT(chordsScheduleGuard): trusted host composition. Cadence floor, enabled cap, missed-window
   * skip and failure fatigue apply to Chords agent schedules only, and are checked on
   * create/update/resume, never on load, so stored schedules keep working.
   */
  setChordsGuard(guard: ChordsGuard.ScheduleChordsGuard): void {
    this.botsCoordinator.setChordsGuard(guard);
  }

  setBotWakeObserver(observer: ScheduleBotsWakeObserver): void {
    this.botsCoordinator.setBotWakeObserver(observer);
  }
  private readonly store: ScheduleStore;

  /** Corrupt schedule files moved aside since start. */
  get quarantinedFileCount(): number {
    return this.store.quarantinedFileCount;
  }

  private readonly logger: Logger;
  private readonly presence: PersonPresence;
  private readonly agentManager: ScheduleAgentManager;
  private readonly agentStorage: AgentStorage;
  private readonly createAgent: BoundCreateAgentCommand;
  private readonly resolveModelRetirement: ScheduleServiceOptions["resolveModelRetirement"];
  private readonly announcedRetirements = new Set<string>();
  private readonly createDirectoryWorkspace: (
    input: ScheduleWorkspaceCreateInput,
  ) => Promise<PersistedWorkspaceRecord>;
  private readonly createPaseoWorktreeWorkspace: (
    input: ScheduleWorkspaceCreateInput,
  ) => Promise<CreateAmbleWorktreeWorkflowResult>;
  private readonly archiveWorkspace: (
    workspaceId: string,
    options?: { retainBackingDirectory?: boolean },
  ) => Promise<"archived" | "blocked" | void>;
  private readonly now: () => Date;
  private readonly runner: ScheduleServiceOptions["runner"];
  private cancellationActivity: object = {};
  private readonly runningScheduleIds = new Set<string>();
  /** Runs recorded as timed out whose original promise may still settle later. */
  private readonly abandonedRunIds = new Set<string>();
  private readonly maxRunMilliseconds: number;
  private readonly liveRunAttempts = new Map<string, ScheduleLiveRunAttempt>();
  private readonly recordRunReceipt: ScheduleServiceOptions["recordRunReceipt"];
  private readonly admitDueRun: ScheduleServiceOptions["admitDueRun"];
  private botsSwitchedOff?: (agentId: string) => Promise<boolean>;
  private readonly continuationAttachment: ScheduleServiceOptions["continuationAttachment"];
  private readonly resolveReset: ScheduleServiceOptions["resolveReset"];
  private readonly runTarget: BotRunTargetService | undefined;
  private readonly heartbeatStops = new Map<string, () => Promise<void>>();
  /** The scheduled run an agent is currently executing, for pushing its outcome. */
  private readonly scheduledPushTargets = new Map<string, { scheduleId: string; runId: string }>();
  private recovering = false;
  private recovery: Promise<void> | null = null;
  private dispatchReady: ReturnType<typeof createDispatchReadiness> | null = null;
  private stopped = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  /** The last finished sweep; until there is one, staleness counts from construction. */
  private sweep: SweeperHeartbeatRecord | null = null;
  private readonly createdAt: string;

  constructor(options: ScheduleServiceOptions) {
    this.logger = options.logger.child({ module: "schedule-service" });
    this.agentManager = options.agentManager;
    this.store = new ScheduleStore(
      join(options.paseoHome, "schedules"),
      this.logger,
      (schedule, change) => {
        // A schedule somebody else wrote keeps Amble's checks on every chat it runs in.
        if (change === "write" && isOutsideWork())
          outsideSteeringFor(this.agentManager)?.mark(`schedule:${schedule.id}`);
        this.syncHeartbeat(schedule, change);
      },
    );
    this.presence = new PersonPresence(
      join(options.paseoHome, "bot", "bots", "person-presence.json"),
      () => this.now(),
    );
    this.agentStorage = options.agentStorage;
    this.createAgent = options.createAgent;
    this.resolveModelRetirement = options.resolveModelRetirement;
    this.createDirectoryWorkspace = options.createDirectoryWorkspace;
    this.createPaseoWorktreeWorkspace = options.createPaseoWorktreeWorkspace;
    this.archiveWorkspace = options.archiveWorkspace;
    this.now = options.now ?? (() => new Date());
    this.runner = options.runner;
    this.recordRunReceipt = options.recordRunReceipt;
    this.admitDueRun = options.admitDueRun;
    this.continuationAttachment = options.continuationAttachment;
    this.resolveReset = options.resolveReset;
    this.runTarget = options.runTarget;
    this.maxRunMilliseconds = options.maxRunMilliseconds ?? DEFAULT_MAX_RUN_MS;
    this.createdAt = this.now().toISOString();
    this.botsCoordinator = new ScheduleBotsCoordinator({
      logger: this.logger,
      isTargetBusy: (schedule) => this.targetBusy(schedule),
      listSchedules: () => this.store.list(),
      personAway: () => this.presence.away(),
      listAgents: () =>
        this.agentManager.listAgents().map((agent) => ({
          agentId: agent.id,
          name: agent.config.title ?? "",
          waiting: [...agent.pendingPermissions.values()].map((request) => request.kind),
          working: agent.lifecycle === "running",
        })),
      createReservedSchedule: (id, requestDigest, record, assertCurrent) =>
        this.store.createReserved(id, requestDigest, record, assertCurrent),
      buildScheduleRecord: (input, fields) => this.buildScheduleRecord(input, fields),
      normalizePrompt,
      validateCadence: validateScheduleCadence,
      pauseSchedule: (id) => this.pause(id),
    });
  }

  recover(): Promise<void> {
    this.stopped = false;
    const ready = (this.dispatchReady ??= createDispatchReadiness());
    return (this.recovery ??= this.recoverSchedules().catch((error) => {
      if (this.dispatchReady === ready) {
        this.recovery = null;
        this.dispatchReady = null;
        ready.resolve();
      }
      throw error;
    }));
  }

  private async recoverSchedules(): Promise<void> {
    this.recovering = true;
    try {
      await this.recoverInterruptedRuns();
      await this.sweepOrphanedSchedules();
    } finally {
      this.recovering = false;
    }
    // Legacy records have no creator provenance. Report counts only; never guess that an
    // unbounded schedule was owner-approved or silently rewrite the owner's saved work.
    const schedules = await this.store.list();
    const unbounded = schedules.filter(
      (schedule) =>
        schedule.status === "active" &&
        schedule.target.type === "new-agent" &&
        schedule.target.config.modeCeiling === undefined,
    ).length;
    if (unbounded > 0)
      this.logger.warn(
        { code: "SCHEDULE_UNBOUNDED_LEGACY", count: unbounded },
        "Active unattended schedules without a permission ceiling require owner review",
      );
    for (const schedule of schedules) {
      this.syncHeartbeat(schedule, "write");
    }
  }

  async start(): Promise<void> {
    const recovery = this.recover();
    await recovery;
    if (this.tickTimer || this.recovery !== recovery) {
      return;
    }
    const timer = setInterval(() => {
      void this.tick().catch((error) => {
        this.logger.error({ err: error }, "Failed to process schedule tick");
      });
    }, SCHEDULE_TICK_INTERVAL_MS);
    (timer as unknown as { unref?: () => void }).unref?.();
    this.tickTimer = timer;
    this.dispatchReady?.resolve();
  }

  async stop(): Promise<void> {
    // Invalidate also reservations still awaiting persistence or initialization.
    // This changes cancellation observation only, never the provider's lifecycle.
    this.cancellationActivity = {};
    this.stopped = true;
    this.recovery = null;
    this.dispatchReady?.resolve();
    this.dispatchReady = null;
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const attempt of this.liveRunAttempts.values()) attempt.close();
    this.liveRunAttempts.clear();
    this.botsCoordinator.stop();
  }

  create(input: CreateScheduleInput): Promise<StoredSchedule> {
    return this.botsCoordinator.serializeCreate(input, () => this.createNow(input));
  }

  private async createNow(input: CreateScheduleInput): Promise<StoredSchedule> {
    const prompt = normalizePrompt(input.prompt, input.taskMode);
    this.runTarget?.validate({ target: input.target, runOn: input.runOn });
    validateScheduleCadence(input.cadence);
    assertCadenceTarget(input.cadence, input.target);
    await this.botsCoordinator.assertCreate(input);
    if (input.contextFrom) await assertContextSource(input.contextFrom, null, this.lookupSchedule);
    return this.createScheduleRecord(input, {
      name: trimOptionalName(input.name),
      prompt,
      target: input.target,
    });
  }

  private async createScheduleRecord(
    input: CreateScheduleInput,
    fields: { name: string | null; prompt: string; target: ScheduleTarget },
  ): Promise<StoredSchedule> {
    return this.store.create(this.buildScheduleRecord(input, fields));
  }

  private buildScheduleRecord(
    input: CreateScheduleInput,
    fields: { name: string | null; prompt: string; target: ScheduleTarget },
  ): Omit<StoredSchedule, "id"> {
    const now = this.now();
    const runOnCreate = input.runOnCreate ?? input.cadence.type === "every";
    let nextRunAt = now;
    if (input.cadence.type === "at") nextRunAt = new Date(input.cadence.at);
    else if (input.cadence.type === "atReset") nextRunAt = new Date(input.cadence.anchorResetsAt);
    else if (!runOnCreate) nextRunAt = computeNextRunAt(input.cadence, now);
    return {
      name: fields.name,
      ...(input.routingEntryBlocked !== undefined
        ? { routingEntryBlocked: input.routingEntryBlocked }
        : {}),
      prompt: fields.prompt,
      ...(input.taskMode !== undefined ? { taskMode: input.taskMode } : {}),
      cadence: input.cadence,
      target: fields.target,
      ...(input.runOn ? { runOn: input.runOn } : {}),
      ...(input.contextFrom ? { contextFrom: input.contextFrom } : {}),
      status: "active",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      nextRunAt: nextRunAt.toISOString(),
      lastRunAt: null,
      pausedAt: null,
      expiresAt: input.expiresAt ?? null,
      maxRuns: normalizeMaxRuns(input.maxRuns),
      runs: [],
      ...withDeviceOwner(undefined, input.deviceOwner),
    };
  }

  // Idempotent create for the MCP write path: repeating a create with the same
  // name and target (e.g. babysit-pr re-registering its heartbeat) refreshes the
  // existing non-completed schedule in place instead of minting a duplicate.
  createOrReplace(input: CreateScheduleInput): Promise<StoredSchedule> {
    return this.botsCoordinator.serializeCreate(input, () => this.createOrReplaceNow(input));
  }

  private async createOrReplaceNow(input: CreateScheduleInput): Promise<StoredSchedule> {
    const name = trimOptionalName(input.name);
    const prompt = normalizePrompt(input.prompt, input.taskMode);
    this.runTarget?.validate({ target: input.target, runOn: input.runOn });
    validateScheduleCadence(input.cadence);
    assertCadenceTarget(input.cadence, input.target);
    await this.botsCoordinator.assertCreateOrReplace(input, name);
    if (name === null) {
      return this.createScheduleRecord(input, { name, prompt, target: input.target });
    }

    const inputTarget = input.target;
    const schedule = await this.store.upsertByNameAndTarget(name, inputTarget, {
      create: async () => {
        return this.buildScheduleRecord(input, { name, prompt, target: inputTarget });
      },
      update: async (current) => {
        const now = this.now();
        const cadence = mergeScheduleCadenceTimezone(current.cadence, input.cadence);
        const runOnCreate = input.runOnCreate ?? cadence.type === "every";
        const nextRunAt = runOnCreate ? now : computeNextRunAt(cadence, now);
        const runOn = input.runOn ?? current.runOn;
        this.runTarget?.validate({
          target: mergeArchiveOnFinish(current.target, inputTarget),
          runOn,
        });
        return {
          ...current,
          ...withDeviceOwner(current.deviceOwners, input.deviceOwner),
          ...(input.routingEntryBlocked !== undefined
            ? {
                routingEntryBlocked:
                  current.routingEntryBlocked === true || input.routingEntryBlocked,
              }
            : {}),
          name,
          prompt: normalizePrompt(input.prompt, input.taskMode ?? current.taskMode),
          ...(input.taskMode !== undefined ? { taskMode: input.taskMode } : {}),
          cadence,
          target: mergeArchiveOnFinish(current.target, inputTarget),
          ...(runOn !== undefined ? { runOn } : {}),
          status: "active",
          pausedAt: null,
          nextRunAt: nextRunAt.toISOString(),
          expiresAt: input.expiresAt ?? null,
          maxRuns: normalizeMaxRuns(input.maxRuns),
          updatedAt: now.toISOString(),
        };
      },
    });
    return schedule;
  }

  async list(): Promise<StoredSchedule[]> {
    return this.store.list();
  }

  captureIdleRuntimeGuard(agentId: string): Promise<() => boolean> {
    return this.store.captureIdleRuntimeGuard(agentId);
  }

  async inspect(id: string): Promise<StoredSchedule> {
    const schedule = await this.store.get(id);
    return requireSchedule(schedule, id);
  }

  async logs(id: string): Promise<ScheduleRun[]> {
    const schedule = await this.inspect(id);
    return [...schedule.runs].sort((left, right) => left.startedAt.localeCompare(right.startedAt));
  }

  /** Cancel only this process's observed foreground attempt. Recurrence is unchanged. */
  async cancelRun(
    input: { id: string; runId: string },
    authorizeCurrentCaller?: AuthorizeScheduleRunCancellation,
  ): Promise<ScheduleRunCancellationResult> {
    const { id, runId } = input;
    const cancel = this.agentManager.cancelAgentRunIfCurrent;
    if (
      !authorizeCurrentCaller ||
      !cancel ||
      this.agentManager.supportsExpectedRunCancellationAdmission !== true
    ) {
      return { status: "unavailable" };
    }
    const attempt = this.liveRunAttempts.get(runId);
    const capability = attempt?.current();
    if (!attempt || !capability || capability.scope.scheduleId !== id) {
      return { status: "not_current" };
    }
    const { scope } = capability;
    let authority: Awaited<ReturnType<AuthorizeScheduleRunCancellation>> | undefined;
    const assertCurrent = () => {
      authority?.assertCurrent();
      const agent = this.agentManager.getAgent(scope.agentId);
      if (
        !authority ||
        this.liveRunAttempts.get(runId) !== attempt ||
        attempt.current() !== capability ||
        !agent ||
        agent.id !== scope.agentId ||
        (agent.workspaceId ?? null) !== scope.workspaceId ||
        agent.activeForegroundTurnId !== capability.turnId
      ) {
        throw new ScheduleRunCancellationNotCurrent();
      }
    };
    const assertAdmissionCurrent = async () => {
      authority = undefined;
      const currentAuthority = await authorizeCurrentCaller(scope);
      currentAuthority.assertCurrent();
      const schedule = await this.store.get(id);
      const run = schedule?.runs.find((entry) => entry.id === runId);
      const record = await this.agentStorage.get(scope.agentId);
      if (
        !schedule ||
        schedule.target.type !== "agent" ||
        schedule.target.agentId !== scope.agentId ||
        !run ||
        run.status !== "running" ||
        run.endedAt !== null ||
        run.agentId !== scope.agentId ||
        run.workspaceId !== scope.workspaceId ||
        run.scheduledFor !== attempt.scheduledFor ||
        run.startedAt !== attempt.startedAt ||
        !record ||
        record.archivedAt ||
        (record.workspaceId ?? null) !== scope.workspaceId
      ) {
        throw new ScheduleRunCancellationNotCurrent();
      }
      authority = currentAuthority;
      assertCurrent();
    };
    try {
      await assertAdmissionCurrent();
      // The admission-aware manager repeats both gates inside its own queue.
      // Never use legacy cancellation or infer an outcome from this reply.
      assertCurrent();
      return await cancel.call(this.agentManager, scope.agentId, {
        clientMessageId: capability.clientMessageId,
        turnId: capability.turnId,
        assertAdmissionCurrent,
        assertCurrent,
      });
    } catch (error) {
      if (error instanceof ScheduleRunCancellationNotCurrent) return { status: "not_current" };
      throw error;
    }
  }

  /** Retry immutable saved metadata only. This never loads an agent or dispatches a run. */
  async retryRunReceipts(id: string): Promise<ScheduleRunReceiptRetryResult> {
    const schedule = await this.inspect(id);
    const result: ScheduleRunReceiptRetryResult = { attempted: 0, failed: 0, unavailable: 0 };
    for (const run of schedule.runs) {
      const receipt = scheduleRunReceipt(id, run);
      if (!receipt || !this.recordRunReceipt) {
        result.unavailable += 1;
        continue;
      }
      // Reconstruct only the originally committed start metadata, never another
      // provider attempt. The injected canonical writer owns idempotent delivery.
      const statuses: ScheduleRun["status"][] =
        run.status === "running" ? [run.status] : ["running", run.status];
      for (const status of statuses) {
        result.attempted += 1;
        if (!(await this.notifyRunReceipt(scheduleRunReceipt(id, run, status)))) result.failed += 1;
      }
    }
    return result;
  }

  /** Writes a finished run's chat notice again. This never loads an agent or dispatches a run. */
  async resendRunNotice(id: string, runId: string): Promise<ScheduleRun> {
    const run = (await this.inspect(id)).runs.find((entry) => entry.id === runId);
    if (!run || run.status === "running" || !scheduleRunReceipt(id, run)) {
      throw new Error("SCHEDULE_RUN_RECEIPT_UNAVAILABLE");
    }
    return this.announceFinishedRun(id, run);
  }

  /** Sends the notice and keeps on the run whether it reached the chat. */
  private async announceFinishedRun(scheduleId: string, run: ScheduleRun): Promise<ScheduleRun> {
    const receipt = scheduleRunReceipt(scheduleId, run);
    if (!receipt || !this.recordRunReceipt) return run;
    const chatNotice = (await this.notifyRunReceipt(receipt)) ? "sent" : "missed";
    try {
      await this.store.update(scheduleId, (schedule) => ({
        ...schedule,
        runs: schedule.runs.map((entry) =>
          entry.id === run.id ? { ...entry, chatNotice } : entry,
        ),
      }));
    } catch (error) {
      // Like the notice itself, its record must never fail the run.
      this.logger.warn({ err: error, scheduleId, runId: run.id }, "Run notice state not saved");
    }
    return { ...run, chatNotice };
  }

  private async notifyRunReceipt(receipt: ScheduleRunReceipt | null): Promise<boolean> {
    if (!receipt || !this.recordRunReceipt) return false;
    try {
      await this.recordRunReceipt(receipt);
      return true;
    } catch (error) {
      // A missing notification must never fail the recorded run, advance cadence
      // differently, replay a prompt or overwrite its successful/failed outcome.
      this.logger.warn(
        {
          code: "SCHEDULE_RUN_RECEIPT_UNAVAILABLE",
          scheduleId: receipt.scheduleId,
          runId: receipt.runId,
          reason: error instanceof Error ? error.message : undefined,
        },
        "Scheduled run receipt could not be saved",
      );
      return false;
    }
  }

  async pause(id: string): Promise<StoredSchedule> {
    const paused = await this.store.update(id, (schedule) => {
      if (schedule.status === "completed") {
        throw new ScheduleStateConflictError(`Schedule ${id} is already completed`);
      }
      if (schedule.status === "paused") {
        return schedule;
      }
      const now = this.now();
      return {
        ...schedule,
        status: "paused" as const,
        nextRunAt: null,
        pausedAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
    });
    return requireSchedule(paused, id);
  }

  async resume(id: string): Promise<StoredSchedule> {
    this.botsCoordinator.assertMutable(id);
    const resumed = await this.store.update(id, async (schedule) => {
      if (schedule.status === "completed") {
        throw new ScheduleStateConflictError(`Schedule ${id} is already completed`);
      }
      if (schedule.status === "active") return schedule;
      await this.botsCoordinator.assertResume(schedule, await this.store.list());
      const now = this.now();
      return {
        ...schedule,
        status: "active" as const,
        pausedAt: null,
        nextRunAt: computeNextRunAt(schedule.cadence, now).toISOString(),
        updatedAt: now.toISOString(),
        // Turning a check-in back on starts its 14 day answer window again.
        ...(schedule.name?.startsWith(CHECK_IN_NAME_PREFIX)
          ? { checkInAnsweredAt: now.toISOString() }
          : {}),
      };
    });
    const result = requireSchedule(resumed, id);
    await this.botsCoordinator.resumed(result);
    return result;
  }

  private readonly lookupSchedule = async (id: string): Promise<StoredSchedule | null> =>
    (await this.store.list()).find((schedule) => schedule.id === id) ?? null;

  async update(input: UpdateScheduleInput, routingEntryBlocked?: boolean): Promise<StoredSchedule> {
    this.botsCoordinator.assertMutable(input.id);
    if (input.contextFrom)
      await assertContextSource(input.contextFrom, input.id, this.lookupSchedule);
    const next = await this.store.update(input.id, async (schedule) => {
      const now = this.now();
      let updated: StoredSchedule =
        routingEntryBlocked === true &&
        (input.prompt !== undefined || input.newAgentConfig !== undefined)
          ? { ...schedule, routingEntryBlocked: true }
          : schedule;
      updated = { ...updated, ...withDeviceOwner(schedule.deviceOwners, input.deviceOwner) };

      if (input.prompt !== undefined || input.taskMode !== undefined) {
        updated = {
          ...updated,
          prompt: normalizePrompt(
            input.prompt ?? schedule.prompt,
            input.taskMode ?? schedule.taskMode,
          ),
        };
      }
      if (input.taskMode !== undefined) {
        updated = { ...updated, taskMode: input.taskMode };
      }

      if (input.name !== undefined) {
        updated = { ...updated, name: trimOptionalName(input.name) };
      }

      if (input.cadence !== undefined) {
        const cadence = mergeScheduleCadenceTimezone(updated.cadence, input.cadence);
        validateScheduleCadence(cadence);
        assertCadenceTarget(cadence, updated.target);
        const nextRunAt =
          updated.status === "active" ? computeNextRunAt(cadence, now).toISOString() : null;
        updated = { ...updated, cadence, nextRunAt };
        await this.botsCoordinator.assertUpdate(updated);
      }

      if (input.newAgentConfig !== undefined) {
        if (updated.target.type !== "new-agent") {
          throw new Error("new-agent config updates are only valid for new-agent target schedules");
        }
        const patchedTarget = applyNewAgentConfig(updated.target, input.newAgentConfig);
        updated = {
          ...updated,
          target: patchedTarget,
        };
      }

      if (input.runOn !== undefined) {
        this.runTarget?.validate({ target: updated.target, runOn: input.runOn });
        updated = { ...updated, runOn: input.runOn };
      }

      updated = { ...updated, ...runInputPatch(input) };

      if (input.maxRuns !== undefined) {
        updated = { ...updated, maxRuns: normalizeMaxRuns(input.maxRuns) };
      }

      if (input.expiresAt !== undefined) {
        updated = { ...updated, expiresAt: input.expiresAt };
      }

      updated = withCheckInAnswer(updated, input.checkInAnswered, now);

      return { ...updated, updatedAt: now.toISOString() };
    });
    const updated = requireSchedule(next, input.id);
    return updated;
  }

  async delete(id: string): Promise<void> {
    this.botsCoordinator.assertMutable(id);
    await this.store.delete(id);
    await this.botsCoordinator.forget(id);
  }

  /**
   * Host-only removal for an agent that is actually being deleted or whose Bot row is being
   * removed. Responsibility wakes are included because their agent is gone. Archive, pause and
   * ordinary schedule controls never call this.
   */
  async deleteForAgent(agentId: string): Promise<number> {
    const schedules = (await this.store.list()).filter(
      (schedule) => schedule.target.type === "agent" && schedule.target.agentId === agentId,
    );
    for (const schedule of schedules) {
      await this.store.delete(schedule.id);
      await this.botsCoordinator.forget(schedule.id);
    }
    return schedules.length;
  }

  private syncHeartbeat(schedule: StoredSchedule, change: "write" | "delete"): void {
    if (schedule.target.type !== "agent") {
      return;
    }
    const { agentId } = schedule.target;
    const { id, name, createdAt } = schedule;
    if (change === "delete" || schedule.status !== "active" || isSpentAutoRestart(schedule)) {
      this.heartbeatStops.delete(id);
      this.agentManager.removeDaemonBackgroundWork({ agentId, namespace: "heartbeat", id });
      return;
    }
    if (this.recovering) {
      return;
    }
    let stop = this.heartbeatStops.get(id);
    if (!stop) {
      const stopHeartbeat = () =>
        this.store.delete(id, (current) => {
          // A queued Stop can reach the store after a pause and resume replaced its row.
          if (
            current?.status !== "active" ||
            current.target.type !== "agent" ||
            current.target.agentId !== agentId ||
            this.heartbeatStops.get(id) !== stopHeartbeat
          ) {
            throw new ScheduleStateConflictError("Background work is no longer available to stop");
          }
        });
      this.heartbeatStops.set(id, stopHeartbeat);
      stop = stopHeartbeat;
    }
    this.agentManager.setDaemonBackgroundWork({
      agentId,
      namespace: "heartbeat",
      id,
      kind: scheduleBackgroundKind(schedule),
      countsAsRunning: false,
      description: name,
      startedAt: createdAt,
      ...heartbeatTiming(schedule),
      stop,
    });
  }

  async completeForAgent(agentId: string): Promise<number> {
    const now = this.now();
    const schedules = await this.store.list();
    const matches = schedules.filter(
      (schedule) =>
        schedule.target.type === "agent" &&
        schedule.target.agentId === agentId &&
        schedule.status !== "completed",
    );
    const results = await Promise.allSettled(
      matches.map((schedule) => this.completeScheduleForAgent(schedule.id, agentId, now)),
    );
    let completed = 0;
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled" && result.value) {
        completed += 1;
      } else if (result.status === "rejected") {
        this.logger.warn(
          {
            err: result.reason,
            scheduleId: matches[index].id,
            agentId,
          },
          "Failed to complete schedule for archived agent; continuing",
        );
      }
    }
    return completed;
  }

  private async completeScheduleForAgent(
    scheduleId: string,
    agentId: string,
    now: Date,
  ): Promise<boolean> {
    let completed = false;
    const updated = await this.store.update(scheduleId, (schedule) => {
      if (
        schedule.target.type !== "agent" ||
        schedule.target.agentId !== agentId ||
        schedule.status === "completed"
      ) {
        return schedule;
      }
      completed = true;
      return completeSchedule(schedule, now);
    });
    requireSchedule(updated, scheduleId);
    return completed;
  }

  async runOnce(
    id: string,
    authorize?: (schedule: StoredSchedule) => void,
    /** Who asked for this manual run; host code supplies it. Absent = a person in the app. */
    initiator: ChordsGuard.ManualRunInitiator = "person",
    /** Redacted vendor-event summary (webhook triggers); appended to this run's prompt only, never stored. */
    eventContext?: string,
    /** True only when the owner asked for this run themselves. Approves outside chained input. */
    ownerApproved = false,
  ): Promise<StoredSchedule> {
    // A request that arrives during startup waits for dispatch to open. A service that was
    // never started dispatches manual runs directly; a stopped one dispatches nothing.
    const ready = this.dispatchReady;
    if (ready) {
      await ready.promise;
      if (!this.tickTimer || this.dispatchReady !== ready) {
        throw new Error("Schedule service stopped before dispatch");
      }
    } else if (this.stopped) {
      throw new Error("Schedule service stopped before dispatch");
    }
    this.botsCoordinator.assertMutable(id);
    const schedule = await this.inspect(id);
    const now = this.now();
    authorize?.(schedule);
    if (authorize) assertExternalScheduleActive(schedule, now);
    if (schedule.status === "completed") {
      throw new ScheduleStateConflictError(`Schedule ${id} is already completed`);
    }
    if (this.runningScheduleIds.has(id)) {
      throw new ScheduleBusyError("SCHEDULE_RUN_IN_PROGRESS", `Schedule ${id} is already running`);
    }
    // After authorization, so a busy answer never discloses state to an
    // unauthorized caller; before any run record or Bot retry signal.
    if (this.targetBusy(schedule)) throw targetBusyError(schedule);
    const placement = await this.decideRunTarget(schedule, now.toISOString());
    if (placement.kind !== "local") {
      await this.recordRunTargetOutcome(id, now, placement, { manual: true });
      return this.inspect(id);
    }
    await this.botsCoordinator.observeWake(schedule, "manual");
    if (!(await this.botsCoordinator.allowsBotDispatch(schedule)))
      throw new Error("BOT_RUNTIME_PAUSED");
    await this.runSchedule(schedule, now, {
      manual: true,
      authorize,
      initiator,
      eventContext,
      ownerApproved,
    });
    return this.inspect(id);
  }

  /**
   * When active schedules exist but no sweep has finished lately, the time of the last one. It
   * cannot speak for a computer that is off or a host that is down: nothing answers then.
   */
  stalledSince(schedules: readonly Pick<StoredSchedule, "status">[]): string | null {
    const health = assessSweeperHealth({
      record: this.sweep ?? { lastSweepAt: this.createdAt, sweepCount: 0 },
      now: this.now(),
      enabledScheduleCount: schedules.filter((schedule) => schedule.status === "active").length,
      staleAfterMs: SWEEP_STALE_MS,
    });
    return health.status === "stalled" ? health.lastSweepAt : null;
  }

  async tick(): Promise<void> {
    const now = this.now();
    const schedules = await this.store.listActive();
    await this.botsCoordinator.tick(now);
    for (const listed of schedules) {
      let schedule = listed;
      if (schedule.status === "active" && schedule.cadence.type === "atReset") {
        const synced = await this.syncResetSchedule(schedule, now);
        // No usage reading yet: hold rather than fire at a guessed time.
        if (!synced.resolved) continue;
        schedule = synced.schedule;
      }
      if (schedule.status !== "active" || !schedule.nextRunAt) {
        continue;
      }
      if (this.runningScheduleIds.has(schedule.id)) {
        // A hung run is released first; the next tick then treats the schedule as idle.
        if (await this.abandonHungRun(schedule, now)) continue;
        if (
          !isOneShotCadence(schedule.cadence) &&
          new Date(schedule.nextRunAt).getTime() <= now.getTime()
        ) {
          await this.skipOverlappingFire(schedule.id, now);
        }
        continue;
      }
      if (shouldCompleteSchedule(schedule, now)) {
        await this.completeScheduleIfDue(schedule.id, now);
        continue;
      }
      if (new Date(schedule.nextRunAt).getTime() > now.getTime()) {
        continue;
      }
      if (await this.pauseUnansweredCheckIn(schedule, now)) continue;
      if (this.admitDueRun && !(await this.admitDueRun(schedule))) {
        await this.store.delete(schedule.id);
        continue;
      }
      const placement = await this.decideRunTarget(schedule, schedule.nextRunAt);
      if (placement.kind !== "local") {
        await this.recordRunTargetOutcome(schedule.id, now, placement, { manual: false });
        continue;
      }
      await this.runSchedule(schedule, now);
    }
    this.sweep = recordSweep({ previous: this.sweep, now: this.now() });
  }

  /**
   * While Bots are switched off nobody is expected to answer, so the unanswered clock starts over
   * instead. The due check-in then stays queued like any other Bot run and fires after the switch
   * is turned back on.
   */
  private async pauseUnansweredCheckIn(schedule: StoredSchedule, now: Date): Promise<boolean> {
    if (!isCheckInUnanswered(schedule, now.getTime())) return false;
    const { target } = schedule;
    if (target.type === "agent" && (await this.botsSwitchedOff?.(target.agentId))) {
      await this.store.update(schedule.id, (current) => ({
        ...current,
        checkInAnsweredAt: now.toISOString(),
      }));
      return false;
    }
    await this.pause(schedule.id);
    return true;
  }

  /**
   * Reconciles an `atReset` schedule with the connection's live usage window. A later end by more
   * than the tolerance is a rollover and is followed; an earlier end is the provider revising the
   * window and is followed too. `resolved: false` means no reading yet: the caller holds the run
   * instead of firing at a guessed time.
   */
  private async syncResetSchedule(
    schedule: StoredSchedule,
    now: Date,
  ): Promise<{ schedule: StoredSchedule; resolved: boolean }> {
    if (schedule.cadence.type !== "atReset" || schedule.target.type !== "agent")
      return { schedule, resolved: false };
    if (!this.resolveReset) return { schedule, resolved: false };
    let resolved: ResolvedUsageReset | null = null;
    try {
      resolved = await this.resolveReset({
        connectionId: schedule.cadence.connectionId,
        agentId: schedule.target.agentId,
      });
    } catch {
      resolved = null;
    }
    if (!resolved) return { schedule, resolved: false };
    const anchor = Date.parse(schedule.cadence.anchorResetsAt);
    const resetsAt = reconcileReset(
      Number.isFinite(anchor) ? anchor : undefined,
      resolved.resetsAt,
    ).resetsAt;
    const at = new Date(resetsAt).toISOString();
    if (schedule.nextRunAt === at && schedule.cadence.anchorResetsAt === at) {
      return { schedule, resolved: true };
    }
    let updated: StoredSchedule | null = null;
    await this.store.update(schedule.id, (current) => {
      if (
        current.status !== "active" ||
        current.cadence.type !== "atReset" ||
        current.target.type !== "agent"
      )
        return current;
      updated = {
        ...current,
        cadence: { ...current.cadence, anchorResetsAt: at },
        nextRunAt: at,
        updatedAt: now.toISOString(),
      };
      return updated;
    });
    return { schedule: updated ?? schedule, resolved: true };
  }

  /**
   * COMPAT(botRunTarget): resolve one due occurrence's placement before any local
   * run record or provider work. A Cloud placement is never executed as a local
   * run. Absent `runOn` keeps the existing local path.
   */
  private async decideRunTarget(
    schedule: StoredSchedule,
    dueAt: string,
  ): Promise<BotRunTargetDecision> {
    if (!this.runTarget) return { kind: "local" };
    try {
      return await this.runTarget.decide({ schedule, dueAt });
    } catch (error) {
      this.logger.warn(
        { err: error, code: "BOT_RUN_TARGET_INVALID", scheduleId: schedule.id },
        "Scheduled run placement could not be resolved",
      );
      return {
        kind: "skipped",
        code: "unavailable",
        message: `${schedule.name ?? "Bot schedule"} was not run: its saved placement could not be read.`,
      };
    }
  }

  /**
   * Saves a skipped or delegated occurrence in run history without counting it as
   * a completed run. A recurring cursor moves past this occurrence; a one-shot
   * schedule completes. A manual attempt never owns the recurrence cursor.
   */
  private async recordRunTargetOutcome(
    scheduleId: string,
    now: Date,
    decision: Exclude<BotRunTargetDecision, { kind: "local" }>,
    options: { manual: boolean },
  ): Promise<void> {
    let scheduledFor = "";
    let notify = false;
    const updated = await this.store.update(scheduleId, (schedule) => {
      if (!isRunTargetFireDue(schedule, now, options.manual)) return schedule;
      scheduledFor = options.manual ? now.toISOString() : (schedule.nextRunAt ?? now.toISOString());
      notify = decision.kind === "skipped" && isNewSkip(schedule, decision.code);
      const error =
        decision.kind === "skipped"
          ? `${BOT_RUN_TARGET_SKIPPED}:${decision.code}: ${decision.message}`
          : `${BOT_RUN_TARGET_DELEGATED}: sent to Amble Cloud; this computer did not run it`;
      const agentId = schedule.target.type === "agent" ? schedule.target.agentId : null;
      const agent = agentId ? this.agentManager.getAgent?.(agentId) : undefined;
      const run: ScheduleRun = {
        id: randomUUID(),
        scheduledFor,
        startedAt: now.toISOString(),
        endedAt: now.toISOString(),
        status: "failed",
        agentId,
        workspaceId: agent?.workspaceId ?? null,
        output: null,
        error,
      };
      const nextRunAt = options.manual
        ? schedule.nextRunAt
        : nextRunAtAfterFire(schedule, scheduledFor, now);
      const next: StoredSchedule = {
        ...schedule,
        nextRunAt,
        updatedAt: now.toISOString(),
        runs: [...schedule.runs, run],
      };
      return isOneShotCadence(schedule.cadence) && !options.manual
        ? { ...next, status: "completed" as const }
        : next;
    });
    const saved = requireSchedule(updated, scheduleId);
    if (notify && scheduledFor) {
      await this.runTarget?.notify({
        schedule: saved,
        decision,
        scheduledFor,
      });
    }
  }

  /**
   * Records a run that has been `running` longer than the limit as failed and releases the
   * schedule. The original promise is left to settle on its own; its late outcome is ignored.
   * Returns true when a run was released.
   */
  private async abandonHungRun(schedule: StoredSchedule, now: Date): Promise<boolean> {
    if (!Number.isFinite(this.maxRunMilliseconds)) return false;
    const hung = schedule.runs.find(
      (run) =>
        run.status === "running" &&
        now.getTime() - new Date(run.startedAt).getTime() > this.maxRunMilliseconds,
    );
    if (!hung) return false;
    const hours = Math.round((this.maxRunMilliseconds / 3_600_000) * 10) / 10;
    const error = `${SCHEDULE_RUN_TIMED_OUT_PREFIX}: still running after ${hours} hours; it was recorded as failed so the next fire can run`;
    this.abandonedRunIds.add(hung.id);
    this.runningScheduleIds.delete(schedule.id);
    this.liveRunAttempts.get(hung.id)?.close();
    this.liveRunAttempts.delete(hung.id);
    this.botsCoordinator.releaseLease(hung.id);
    this.logger.warn(
      { code: "SCHEDULE_RUN_TIMED_OUT", scheduleId: schedule.id, runId: hung.id },
      "Scheduled run exceeded its time limit",
    );
    await this.finishRun({
      scheduleId: schedule.id,
      runId: hung.id,
      status: "failed",
      agentId: null,
      output: null,
      error,
      targetGone: false,
      manual: false,
    });
    await this.botsCoordinator.handleRunFailed(schedule, hung.id, error);
    return true;
  }

  /** Records one skipped fire and advances the cursor past `now`; never queues a catch-up run. */
  private async skipOverlappingFire(scheduleId: string, now: Date): Promise<void> {
    await this.store.update(scheduleId, (schedule) => {
      if (
        schedule.status !== "active" ||
        !schedule.nextRunAt ||
        isOneShotCadence(schedule.cadence) ||
        new Date(schedule.nextRunAt).getTime() > now.getTime() ||
        shouldCompleteSchedule(schedule, now)
      ) {
        return schedule;
      }
      const scheduledFor = schedule.nextRunAt;
      const nextRunAt = advanceNextRunAtPast(
        schedule.cadence,
        computeNextRunAt(schedule.cadence, new Date(scheduledFor)),
        now,
      ).toISOString();
      const skippedRun: ScheduleRun = {
        id: randomUUID(),
        scheduledFor,
        startedAt: now.toISOString(),
        endedAt: now.toISOString(),
        status: "failed",
        agentId: null,
        output: null,
        error: `${SKIPPED_OVERLAP_PREFIX}: ${OVERLAP_SKIP_REASON}; the fire due ${scheduledFor} was not run; next run ${nextRunAt}`,
      };
      return {
        ...schedule,
        nextRunAt,
        updatedAt: now.toISOString(),
        runs: [...schedule.runs, skippedRun],
      };
    });
    this.logger.info({ scheduleId, reason: OVERLAP_SKIP_REASON }, "Schedule fire skipped");
  }

  private async completeScheduleIfDue(scheduleId: string, now: Date): Promise<void> {
    await this.store.update(scheduleId, (schedule) => {
      if (
        schedule.status !== "active" ||
        !schedule.nextRunAt ||
        !shouldCompleteSchedule(schedule, now)
      ) {
        return schedule;
      }
      return completeSchedule(schedule, now);
    });
  }

  private async recoverInterruptedRuns(): Promise<void> {
    const schedules = await this.store.list();
    const now = this.now();
    await Promise.all(
      schedules.map((schedule) => this.recoverInterruptedSchedule(schedule.id, now)),
    );
  }

  private async recoverInterruptedSchedule(scheduleId: string, now: Date): Promise<void> {
    let interruptedRunId: string | null = null;
    const interruptedWorkspaces: Array<{
      workspaceId: string;
      agentId: string | null;
      runId: string;
      retainBackingDirectory: boolean;
    }> = [];
    const recovered = await this.store.update(scheduleId, async (current) => {
      let updated = { ...current };
      let dirty = false;

      const runningIndex = updated.runs.findIndex((run) => run.status === "running");
      if (runningIndex !== -1) {
        const runs = [...updated.runs];
        const runningRun = runs[runningIndex];
        interruptedRunId = runningRun.id;
        if (
          updated.target.type === "new-agent" &&
          runningRun.workspaceId &&
          shouldArchiveScheduleRunWorkspace({
            agentId: runningRun.agentId,
            archiveOnFinish: updated.target.config.archiveOnFinish,
          })
        ) {
          interruptedWorkspaces.push({
            workspaceId: runningRun.workspaceId,
            agentId: runningRun.agentId,
            runId: runningRun.id,
            retainBackingDirectory: shouldRetainScheduleRunBackingDirectory(updated.target.config),
          });
        }
        runs[runningIndex] = {
          ...runningRun,
          status: "failed",
          endedAt: now.toISOString(),
          error: INTERRUPTED_SCHEDULE_RUN_ERROR,
        };
        updated = { ...updated, runs };
        dirty = true;
      }

      if (
        (updated.status === "active" || runningIndex !== -1) &&
        shouldCompleteSchedule(updated, now)
      ) {
        return completeSchedule(updated, now);
      }

      if (updated.status === "active" && !isUnstartedSingleRunForExistingAgent(updated)) {
        const nextRunAt = nextRunAfterSlot(updated, updated.runs.at(-1)?.scheduledFor, now);
        if (
          nextRunAt &&
          nextRunAt !== updated.nextRunAt &&
          (await this.botsCoordinator.allowsBotDispatch(updated))
        ) {
          updated.nextRunAt = nextRunAt;
          dirty = true;
        }
      }

      if (dirty) {
        return { ...updated, updatedAt: now.toISOString() };
      }
      return current;
    });
    if (interruptedRunId && recovered) {
      const run = recovered.runs.find((entry) => entry.id === interruptedRunId);
      if (run) await this.announceFinishedRun(scheduleId, run);
    }
    const interruptedWorkspace = interruptedWorkspaces[0];
    if (!interruptedWorkspace) {
      return;
    }
    try {
      await this.archiveWorkspace(interruptedWorkspace.workspaceId, {
        retainBackingDirectory: interruptedWorkspace.retainBackingDirectory,
      });
    } catch (error) {
      this.logger.warn(
        {
          err: error,
          agentId: interruptedWorkspace.agentId,
          workspaceId: interruptedWorkspace.workspaceId,
          scheduleId,
          runId: interruptedWorkspace.runId,
        },
        "Failed to archive interrupted scheduled workspace after daemon restart",
      );
    }
  }

  // Orphaned agent-target schedules (agent deleted while the daemon was down, or
  // archived before completeForAgent existed) can never fire successfully. Complete
  // them on startup so they stop ticking and surface as ended in the UI.
  private async sweepOrphanedSchedules(): Promise<void> {
    const now = this.now();
    const schedules = await this.store.list();
    await Promise.all(schedules.map((schedule) => this.sweepOrphanedSchedule(schedule.id, now)));
  }

  private async sweepOrphanedSchedule(scheduleId: string, now: Date): Promise<void> {
    await this.store.update(scheduleId, async (schedule) => {
      if (schedule.target.type !== "agent" || schedule.status === "completed") {
        return schedule;
      }
      const record = await this.agentStorage.get(schedule.target.agentId);
      if (record && !record.archivedAt) {
        return schedule;
      }
      return completeSchedule(schedule, now);
    });
  }

  private async finishFailedScheduleRun(
    scheduleWithRun: StoredSchedule,
    runId: string,
    error: unknown,
    manual: boolean,
  ): Promise<ScheduleBusyError | null> {
    // A run already recorded as timed out keeps that outcome.
    if (this.abandonedRunIds.has(runId)) return null;
    if (
      error instanceof ScheduleBusyError ||
      error instanceof ScheduleDeferredError ||
      (error instanceof Error && error.message === "BOT_RESPONSIBILITY_DEFERRED")
    ) {
      await this.botsCoordinator.handleRunDeferred(scheduleWithRun, runId);
      await this.store.update(scheduleWithRun.id, (current) => {
        const run = current.runs.find((row) => row.id === runId);
        if (!run || run.status !== "running")
          throw new Error("SCHEDULE_DEFERRED_RUN_CHANGED", { cause: error });
        // A manual attempt never owns the recurrence cursor; a deferred
        // scheduled occurrence returns its claimed slot for the next idle tick.
        let nextRunAt: string | null = null;
        if (manual) {
          nextRunAt = current.nextRunAt;
        } else if (current.status === "active") {
          nextRunAt = run.scheduledFor;
        }
        return {
          ...current,
          runs: current.runs.filter((row) => row.id !== runId),
          nextRunAt,
        };
      });
      // An explicit or external attempt gets the busy answer instead of a
      // silent no-op; a timer occurrence stays pending for the next idle tick.
      if (!manual) return null;
      if (error instanceof ScheduleBusyError) return error;
      return error instanceof ScheduleDeferredError ? targetBusyError(scheduleWithRun) : null;
    }
    const errorMessage = error instanceof Error ? error.message : String(error);
    await this.finishRun({
      scheduleId: scheduleWithRun.id,
      runId,
      status: "failed",
      agentId: null,
      output: null,
      error: errorMessage,
      targetGone: error instanceof ScheduleTargetGoneError,
      manual,
    });
    await this.botsCoordinator.handleRunFailed(scheduleWithRun, runId, errorMessage);
    return null;
  }
  private async runSchedule(
    schedule: StoredSchedule,
    now: Date,
    options?: {
      manual?: boolean;
      authorize?: (schedule: StoredSchedule) => void;
      initiator?: ChordsGuard.ManualRunInitiator;
      eventContext?: string;
      ownerApproved?: boolean;
    },
  ): Promise<void> {
    const manual = options?.manual === true;
    const trigger = scheduleSendTrigger(schedule, manual, options?.eventContext);
    const cancellationActivity = this.cancellationActivity;
    // Reserve before store I/O; persisted history cannot prove a run is still alive.
    this.runningScheduleIds.add(schedule.id);
    let reservedRunId: string | undefined;
    try {
      let runId: string;
      let scheduleWithRun: StoredSchedule;
      if (manual) {
        runId = randomUUID();
        const runningRun: ScheduleRun = {
          id: runId,
          scheduledFor: now.toISOString(),
          startedAt: now.toISOString(),
          endedAt: null,
          status: "running",
          agentId: null,
          output: null,
          error: null,
        };
        scheduleWithRun = await this.appendRunningRun(schedule.id, runningRun);
      } else {
        const claimed = await this.claimDueRun(schedule.id, now);
        if (!claimed) {
          return;
        }
        ({ schedule: scheduleWithRun, runId } = claimed);
      }
      reservedRunId = runId;

      try {
        try {
          options?.authorize?.(scheduleWithRun);
          // The audit start row is written before the action; if it cannot be, the run fails.
          await this.botsCoordinator.beforeRun(scheduleWithRun, runId, {
            manual,
            initiator: options?.initiator ?? "person",
          });
          if (options?.authorize) {
            const current = await this.inspect(scheduleWithRun.id);
            options.authorize(current);
            assertExternalScheduleActive(current, this.now());
          }
          // The stored schedule and its review hash are untouched; only this run sees the context.
          const chained = await withChainedResult(
            options?.eventContext
              ? {
                  ...scheduleWithRun,
                  prompt: `${scheduleWithRun.prompt}

${options.eventContext}`,
                }
              : scheduleWithRun,
            this.lookupSchedule,
            options,
          );
          const input = await this.botsCoordinator.withMorningBrief(chained, now, manual);
          const executing = input.schedule;
          const result = input.skipped
            ? { agentId: null, output: input.skipped, outsideContent: false }
            : await this.perform(executing, runId, manual, cancellationActivity, trigger);
          await this.finishRun({
            scheduleId: schedule.id,
            runId,
            status: "succeeded",
            agentId: result.agentId,
            output: result.output,
            outsideContent: runOutsideContent(trigger, input, result),
            error: null,
            targetGone: false,
            manual,
          });
        } catch (error) {
          const busy = await this.finishFailedScheduleRun(scheduleWithRun, runId, error, manual);
          if (busy) throw busy;
          return;
        }
        if (this.abandonedRunIds.has(runId)) return;
        await this.botsCoordinator.handleRunSucceeded(scheduleWithRun, runId);
      } finally {
        this.botsCoordinator.releaseLease(runId);
        this.liveRunAttempts.get(runId)?.close();
        this.liveRunAttempts.delete(runId);
      }
    } finally {
      // A run released as timed out no longer owns the reservation; a newer run may.
      if (reservedRunId === undefined || !this.abandonedRunIds.delete(reservedRunId)) {
        this.runningScheduleIds.delete(schedule.id);
      }
    }
  }

  private async claimDueRun(
    scheduleId: string,
    now: Date,
  ): Promise<{ schedule: StoredSchedule; runId: string } | null> {
    let claimed: { schedule: StoredSchedule; runId: string } | null = null;
    const skipped: { value: SkippedScheduleWindow | null } = { value: null };
    await this.store.update(scheduleId, async (schedule) => {
      if (
        schedule.status !== "active" ||
        !schedule.nextRunAt ||
        shouldCompleteSchedule(schedule, now) ||
        new Date(schedule.nextRunAt).getTime() > now.getTime()
      ) {
        return schedule;
      }

      // A busy or paused deferral keeps the cursor overdue; it is never a missed window.
      if (
        !(await this.botsCoordinator.allowsBotDispatch(schedule)) ||
        !(await this.botsCoordinator.allowsDueDispatch(schedule))
      ) {
        this.botsCoordinator.noteDeferred(schedule);
        return schedule;
      }

      const missed = await this.botsCoordinator.resolveMissedWindow(schedule, now);
      if (missed) {
        skipped.value = missed;
        return missed.schedule;
      }

      const scheduledFor = schedule.nextRunAt;
      const isFinalRun =
        isOneShotCadence(schedule.cadence) ||
        (schedule.maxRuns !== null && countCompletedRuns(schedule) + 1 >= schedule.maxRuns);
      const nextRunAt = isFinalRun
        ? null
        : advanceNextRunAtPast(
            schedule.cadence,
            computeNextRunAt(schedule.cadence, new Date(scheduledFor)),
            now,
          ).toISOString();

      // Claim the due slot and advance its cursor in the same serialized update.
      // A tick can hold a stale list while another tick finishes this schedule.
      const runId = randomUUID();
      const runningRun: ScheduleRun = {
        id: runId,
        scheduledFor,
        startedAt: now.toISOString(),
        endedAt: null,
        status: "running",
        agentId: null,
        output: null,
        error: null,
      };
      const updated: StoredSchedule = {
        ...schedule,
        nextRunAt,
        updatedAt: now.toISOString(),
        runs: [...schedule.runs, runningRun],
      };
      claimed = { schedule: updated, runId };
      return updated;
    });
    await this.botsCoordinator.notifySkippedWindow(skipped.value);
    return claimed;
  }

  private async appendRunningRun(
    scheduleId: string,
    runningRun: ScheduleRun,
  ): Promise<StoredSchedule> {
    const updated = await this.store.update(scheduleId, async (schedule) => {
      if (!(await this.botsCoordinator.allowsBotDispatch(schedule)))
        throw new Error("BOT_RUNTIME_PAUSED");
      return { ...schedule, updatedAt: runningRun.startedAt, runs: [...schedule.runs, runningRun] };
    });
    return requireSchedule(updated, scheduleId);
  }

  private perform(
    ...run: Parameters<ScheduleService["executeSchedule"]>
  ): ReturnType<ScheduleService["executeSchedule"]> {
    const work = () => (this.runner ? this.runner(run[0], run[1]) : this.executeSchedule(...run));
    const schedule = run[0];
    const steering = outsideSteeringFor(this.agentManager);
    if (!steering?.has(`schedule:${schedule.id}`)) return work();
    // The owner may have written to the chat since; the schedule's words are still not theirs.
    if (schedule.target.type === "agent") steering.mark(schedule.target.agentId);
    return asOutsideWork(work);
  }

  /** A person sent, approved or scheduled something: an away break ends. */
  notePersonAction(): void {
    void this.presence.note().catch((error: unknown) => {
      this.logger.warn({ err: error }, "Could not record the person's last action");
    });
  }

  private async finishRun(params: {
    scheduleId: string;
    runId: string;
    status: "succeeded" | "failed";
    agentId: string | null;
    output: string | null;
    outsideContent?: boolean;
    error: string | null;
    targetGone: boolean;
    manual: boolean;
  }): Promise<void> {
    // A Stop can delete the schedule while its already launched turn is still running.
    let alreadyEnded = false as boolean;
    const updatedSchedule = await this.store.update(params.scheduleId, (schedule) => {
      const now = this.now();
      // A run ends once: a late outcome from a run recorded as timed out is dropped.
      if (schedule.runs.some((run) => run.id === params.runId && run.status !== "running")) {
        alreadyEnded = true;
        return schedule;
      }
      const completedRuns = schedule.runs.map((run) =>
        run.id === params.runId
          ? {
              ...run,
              status: params.status,
              endedAt: now.toISOString(),
              agentId: run.agentId ?? params.agentId,
              output: params.output,
              error: params.error,
              outsideContent: params.outsideContent,
            }
          : run,
      );
      let updated: StoredSchedule = {
        ...schedule,
        runs: completedRuns,
        lastRunAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };

      if (params.targetGone) {
        // The target is permanently gone; retrying only burns the schedule down to
        // its expiry, so complete it now regardless of manual/scheduled origin.
        updated = completeSchedule(updated, now);
      } else if (updated.status === "completed") {
        // Completed concurrently (e.g. the target agent was archived mid-run);
        // record the run outcome but leave the schedule terminal — don't advance.
      } else if (params.manual) {
        // Manual one-shot runs do not advance the cadence or recompute completion.
      } else if (shouldCompleteSchedule(updated, now)) {
        updated = completeSchedule(updated, now);
      } else if (updated.status === "paused") {
        updated = {
          ...updated,
          nextRunAt: null,
        };
      } else {
        // Every runner invocation has a recorded run with this id.
        const finishedRun = completedRuns.find((run) => run.id === params.runId)!;
        updated = {
          ...updated,
          nextRunAt: nextRunAfterSlot(updated, finishedRun.scheduledFor, now),
        };
      }

      return updated;
    });
    // A deleted schedule has nothing left to settle or report.
    if (!updatedSchedule || alreadyEnded) return;
    const committed = updatedSchedule;
    const finished = committed.runs.find((run) => run.id === params.runId);
    if (finished) await this.announceFinishedRun(params.scheduleId, finished);
    await this.botsCoordinator.settleRun(committed, params);
  }

  private async recordRunWorkspace(params: {
    scheduleId: string;
    runId: string;
    workspaceId: string | null;
    agentId: string | null;
  }): Promise<void> {
    const updatedSchedule = await this.store.update(params.scheduleId, (schedule) => ({
      ...schedule,
      updatedAt: this.now().toISOString(),
      runs: schedule.runs.map((run) => {
        if (run.id !== params.runId || run.status !== "running") return run;
        if (
          (run.agentId && params.agentId && run.agentId !== params.agentId) ||
          (run.workspaceId !== undefined && run.workspaceId !== params.workspaceId)
        )
          throw new Error("SCHEDULE_RUN_TARGET_CHANGED");
        return { ...run, workspaceId: params.workspaceId, agentId: run.agentId ?? params.agentId };
      }),
    }));
    const committed = requireSchedule(updatedSchedule, params.scheduleId);
    const run = committed.runs.find((entry) => entry.id === params.runId);
    if (run) await this.notifyRunReceipt(scheduleRunReceipt(params.scheduleId, run));
  }

  private assertForegroundScheduleReceipt(
    receipt: Awaited<ScheduleLiveRunAttempt["completion"]>,
  ): void {
    if (receipt.status !== "recorded") throw new Error("SCHEDULE_RUN_OUTCOME_UNAVAILABLE");
    if (receipt.terminal === "turn_canceled") throw new Error("SCHEDULE_RUN_CANCELED");
    if (receipt.terminal === "turn_failed") throw new Error("SCHEDULE_RUN_FAILED");
    if (receipt.stoppedEarly) throw new Error(SCHEDULE_TURN_STOPPED_EARLY);
  }

  private async existingAgentRunAdmission(
    schedule: StoredSchedule,
    agent: { id: string; provider: string },
    attempt: ScheduleLiveRunAttempt,
    lease: ScheduleResponsibilityLease | undefined,
  ): Promise<StartAgentRunOptions> {
    // A device that wrote this schedule may have lost the connected accounts since.
    await this.agentManager.assertMaySpeakInto?.(
      (schedule.deviceOwners ?? []).map((principalId) => ({ kind: "device", principalId })),
      agent.id,
    );
    const dispatchOptions = await this.botsCoordinator.existingAgentDispatchOptions(agent.id);
    const runOptions: AgentRunOptions = { ...scheduleRunOptions(schedule) };
    const assertCanRun = () => {
      runOptions.assertCanRun?.();
      lease?.assertCanRun();
      if (lease || isOneShotCadence(schedule.cadence)) {
        // Synchronous turn admission below has no replace/steer fallback.
        const current = this.agentManager.getAgent(agent.id);
        const foreground = this.agentManager.getCurrentForegroundRun?.(agent.id);
        const ownsTurn = foreground?.clientMessageId === attempt.clientMessageId;
        if (
          !ownsTurn &&
          (this.agentManager.hasInFlightRun(agent.id) || current?.pendingPermissions.size)
        )
          throw new ScheduleDeferredError();
      }
    };
    const assertAdmissionCurrent = async () => {
      await runOptions.assertAdmissionCurrent?.();
      await lease?.assertAdmissionCurrent();
      assertCanRun();
    };
    await assertAdmissionCurrent();
    return {
      ...(lease || isOneShotCadence(schedule.cadence)
        ? { replaceRunning: false }
        : dispatchOptions),
      runOptions: {
        ...runOptions,
        ...lease?.runOptions,
        ...(lease ? { suppressRoutineCompletion: true, deferSystemNotifications: true } : {}),
        ...(lease || isOneShotCadence(schedule.cadence)
          ? { assertCanRun, assertAdmissionCurrent }
          : {}),
        goalUserRequest: false,
        ...(schedule.routingEntryBlocked !== undefined
          ? { routingEntryBlocked: schedule.routingEntryBlocked }
          : {}),
        clientMessageId: attempt.clientMessageId,
      },
    };
  }
  private async waitExistingAgentRunResult(
    agentId: string,
    dispatch: Awaited<ReturnType<typeof startAgentRun>>,
    attempt: ScheduleLiveRunAttempt,
  ): Promise<ScheduleExecutionResult> {
    const waitResult = await this.agentManager.waitForAgentEvent(agentId, {
      waitForActive: true,
    });
    if (waitResult.permission) {
      throw new Error(
        `Scheduled agent ${agentId} is waiting for permission${waitingFor(waitResult.permission)}`,
      );
    }
    // Idle and an interrupt ACK do not establish this attempt's outcome.
    // This receipt comes from the same canonical iterator that accepted it.
    if (dispatch.disposition !== "turn_started")
      throw new Error("SCHEDULE_RUN_OUTCOME_UNAVAILABLE");
    const receipt = await attempt.completion;
    this.assertForegroundScheduleReceipt(receipt);
    if (waitResult.status === "error") {
      throw new Error(waitResult.lastMessage ?? `Scheduled agent ${agentId} failed`);
    }
    return {
      agentId: agentId,
      output: buildRunOutput({
        output: null,
        timelineText: "",
        finalText: waitResult.lastMessage ?? "",
      }),
    };
  }

  private async requireTargetAgentRecord(agentId: string) {
    const record = await this.agentStorage.get(agentId);
    if (!record) {
      throw new ScheduleTargetGoneError(`Agent ${agentId} no longer exists`);
    }
    if (record.archivedAt) {
      throw new ScheduleTargetGoneError(`Agent ${agentId} is archived`);
    }
    return record;
  }

  private async executeExistingAgentSchedule(
    schedule: StoredSchedule,
    runId: string,
    agentId: string,
    manual: boolean,
    cancellationActivity: object | undefined,
    trigger: ScheduleSendTrigger,
  ): Promise<ScheduleExecutionResult> {
    const lease = await this.botsCoordinator.acquireExecutionLease(schedule.id, runId);
    const record = await this.requireTargetAgentRecord(agentId);

    // Freeze this attempt's original scope before provider initialization. A
    // later agent move cannot redirect its completion or recovery notification.
    await this.recordRunWorkspace({
      scheduleId: schedule.id,
      runId,
      agentId: record.id,
      workspaceId: record.workspaceId ?? null,
    });
    await this.botsCoordinator.recheckLease(lease);

    const agent = await ensureAgentLoaded(agentId, {
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      logger: this.logger,
      initializationAdmission: lease?.initializationAdmission,
    });
    await this.botsCoordinator.recheckLease(lease);
    if (agent.id !== record.id || (agent.workspaceId ?? null) !== (record.workspaceId ?? null)) {
      throw new Error("SCHEDULE_RUN_TARGET_CHANGED");
    }
    if (this.agentManager.hasInFlightRun(agent.id)) {
      // A scheduled occurrence loses a race with foreground work only after the
      // claim advanced its cursor. Defer it so the cursor is refunded instead of
      // recording a failed run. An explicit or external run reports the typed
      // busy refusal without a run record, so its caller can wait and retry.
      if (manual) throw targetBusyError(schedule);
      throw new ScheduleDeferredError();
    }
    // After the target, archive and busy checks, so a refused run reads nothing.
    // Parts come from the saved instruction, never from event context appended to this run.
    const checklist = lease
      ? null
      : await this.botsCoordinator.routineChecklist(
          agentId,
          (await this.inspect(schedule.id)).prompt,
        );
    const body = [buildScheduleFireBody(schedule, runId), checklist?.notice]
      .filter(Boolean)
      .join("\n\n");
    const savedRun = schedule.runs.find((run) => run.id === runId);
    if (!savedRun) throw new Error("SCHEDULE_RUN_TARGET_CHANGED");
    const sendDetails = buildScheduleSendDetails({
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      runId,
      messageId: scheduleRunClientMessageId(schedule.id, runId),
      scheduledFor: savedRun.scheduledFor,
      sentAt: savedRun.startedAt,
      trigger,
      cadence: schedule.cadence,
    });
    const attempt = new ScheduleLiveRunAttempt(
      {
        scheduleId: schedule.id,
        runId,
        agentId: record.id,
        workspaceId: record.workspaceId ?? null,
      },
      savedRun,
    );
    if (cancellationActivity !== this.cancellationActivity) attempt.close();
    else this.liveRunAttempts.set(runId, attempt);
    const pushTarget = { scheduleId: schedule.id, runId };
    this.scheduledPushTargets.set(agent.id, pushTarget);
    try {
      const options = await this.existingAgentRunAdmission(schedule, agent, attempt, lease);
      const continuation = await this.continuationAttachment?.(schedule, savedRun.scheduledFor);
      const dispatch = await startAgentRun(
        attempt.controller(this.agentManager),
        agent.id,
        buildScheduledNotification(body, sendDetails, continuation ? [continuation] : undefined),
        this.logger,
        options,
      );
      const result = await this.waitExistingAgentRunResult(agent.id, dispatch, attempt);
      return checklist ? { ...result, output: checklist.report(result.output) } : result;
    } finally {
      attempt.close();
      if (this.liveRunAttempts.get(runId) === attempt) this.liveRunAttempts.delete(runId);
      if (this.scheduledPushTargets.get(agent.id)?.runId === runId)
        this.scheduledPushTargets.delete(agent.id);
    }
  }

  /**
   * A finished run's agent is only safe to archive once it is idle. A missing
   * agent (already archived, or never created) has nothing to archive and does
   * not block the workspace archive.
   */
  private isRunAgentBusy(agentId: string): boolean {
    const agent = this.agentManager.getAgent(agentId);
    if (!agent) return false;
    return Boolean(
      agent.pendingPermissions.size ||
      agent.lifecycle === "running" ||
      agent.lifecycle === "initializing",
    );
  }

  /**
   * Archive the run's workspace, then the run's chat explicitly. The workspace archive
   * also cascades to its agents, but its per-agent failures are swallowed, so a
   * chat could outlive its workspace. A workspace that stays active keeps its chat.
   * Neither archive may change the run outcome.
   */
  private async archiveFinishedRunArtifacts(input: {
    scheduleId: string;
    runId: string;
    config: Extract<ScheduleTarget, { type: "new-agent" }>["config"];
    agentId: string | null;
    workspace: PersistedWorkspaceRecord | null;
  }): Promise<void> {
    const wantsArchive = input.config.archiveOnFinish !== false;
    if (input.agentId !== null && this.isRunAgentBusy(input.agentId)) {
      if (wantsArchive) {
        this.logger.info(
          { agentId: input.agentId, scheduleId: input.scheduleId, runId: input.runId },
          "Skipped archiving scheduled run agent because it is still active",
        );
      }
      return;
    }

    // The workspace goes first. A workspace that stays active (uncommitted changes, a refused
    // check) keeps the run's chat with it, so the work remains reachable from the app.
    let workspaceStayedActive = false;
    if (
      input.workspace &&
      shouldArchiveScheduleRunWorkspace({
        agentId: input.agentId,
        archiveOnFinish: input.config.archiveOnFinish,
      })
    ) {
      try {
        const outcome = await this.archiveWorkspace(input.workspace.workspaceId, {
          retainBackingDirectory: shouldRetainScheduleRunBackingDirectory(input.config),
        });
        workspaceStayedActive = outcome === "blocked";
      } catch (error) {
        workspaceStayedActive = true;
        this.logger.warn(
          {
            err: error,
            agentId: input.agentId,
            workspaceId: input.workspace.workspaceId,
            scheduleId: input.scheduleId,
            runId: input.runId,
          },
          "Failed to archive scheduled workspace after run",
        );
      }
    }

    if (
      wantsArchive &&
      !workspaceStayedActive &&
      input.agentId !== null &&
      this.agentManager.getAgent(input.agentId)
    ) {
      try {
        await this.agentManager.archiveAgent(input.agentId);
      } catch (error) {
        this.logger.warn(
          { err: error, agentId: input.agentId, scheduleId: input.scheduleId, runId: input.runId },
          "Failed to archive scheduled run agent after run",
        );
      }
    }
  }

  /** The most limited paired device that wrote this schedule owns the agents it starts. */
  private scheduleRunOwner(schedule: StoredSchedule): AgentOwner | undefined {
    const owners = (schedule.deviceOwners ?? []).map(
      (principalId): AgentOwner => ({
        kind: "device",
        principalId,
      }),
    );
    return (
      owners.find((owner) => this.agentManager.mayUseConnectedAccounts?.(owner) === false) ??
      owners[0]
    );
  }

  private async executeSchedule(
    schedule: StoredSchedule,
    runId: string,
    manual = false,
    cancellationActivity?: object,
    trigger: ScheduleSendTrigger = "schedule",
  ): Promise<ScheduleExecutionResult> {
    if (schedule.target.type === "agent") {
      return this.executeExistingAgentSchedule(
        schedule,
        runId,
        schedule.target.agentId,
        manual,
        cancellationActivity,
        trigger,
      );
    }

    const config = schedule.target.type === "new-agent" ? schedule.target.config : null;
    if (!config) {
      throw new Error(`Schedule ${schedule.id} target changed during execution`);
    }
    await this.assertNewAgentCwdDirectory(config.cwd);
    let workspace: PersistedWorkspaceRecord | null = null;
    let agentId: string | null = null;
    try {
      // A schedule created or edited by an agent never runs above that agent's tier.
      assertScheduleWithinCeiling({
        ceiling: config.modeCeiling,
        provider: config.provider,
        modeId: config.modeId,
        featureValues: config.featureValues,
      });
      workspace = await this.createScheduleRunWorkspace(config, schedule.prompt);
      await this.recordRunWorkspace({
        scheduleId: schedule.id,
        runId,
        workspaceId: workspace.workspaceId,
        agentId: null,
      });
      const runConfig = {
        ...config,
        cwd: workspace.cwd,
        ...(await this.retiredModelOverride(schedule.id, config)),
      };
      const created = await this.createAgent({
        kind: "mcp",
        owner: this.scheduleRunOwner(schedule),
        // Authority was checked against the creator's ceiling just above.
        modeActor: INTERNAL_ACTOR,
        routingEntryOwner:
          config.modeCeiling === undefined && schedule.routingEntryBlocked === false
            ? true
            : undefined,
        routingEntryBlocked: schedule.routingEntryBlocked,
        routingModeCeiling: config.modeCeiling,
        provider: formatScheduleProviderModel(runConfig),
        config: buildScheduleAgentConfig(runConfig),
        cwd: workspace.cwd,
        workspaceId: workspace.workspaceId,
        title: resolveScheduleAgentTitle(config, schedule.prompt),
        labels: {
          "paseo.schedule-id": schedule.id,
          "paseo.schedule-run": runId,
        },
        mode: config.modeId,
        thinking: config.thinkingOptionId,
        // Unattended (no one to approve) only when the creator could have granted that itself.
        unattended: config.modeCeiling === undefined || config.modeCeiling <= 1,
        promptFailure: "return-error",
        subscribe: false,
      });
      const agent = created.snapshot;
      agentId = agent.id;
      this.scheduledPushTargets.set(agent.id, { scheduleId: schedule.id, runId });
      await this.recordRunWorkspace({
        scheduleId: schedule.id,
        runId,
        workspaceId: workspace.workspaceId,
        agentId,
      });
      if (created.initialPromptError) {
        throw created.initialPromptError;
      }
      const savedRun = schedule.runs.find((run) => run.id === runId);
      const sendDetails = savedRun
        ? buildScheduleSendDetails({
            scheduleId: schedule.id,
            scheduleName: schedule.name,
            runId,
            messageId: scheduleRunClientMessageId(schedule.id, runId),
            scheduledFor: savedRun.scheduledFor,
            sentAt: savedRun.startedAt,
            trigger,
            cadence: schedule.cadence,
          })
        : null;
      const result = await this.agentManager.runAgent(
        agent.id,
        sendDetails ? buildScheduledPrompt(schedule.prompt, sendDetails) : schedule.prompt,
        {
          ...scheduleRunOptions(schedule),
          ...(schedule.routingEntryBlocked !== undefined
            ? { routingEntryBlocked: schedule.routingEntryBlocked }
            : {}),
          ...(sendDetails ? { clientMessageId: sendDetails.messageId } : {}),
        },
      );
      const waitResult = await this.agentManager.waitForAgentEvent(agent.id, {
        waitForActive: true,
      });
      if (result.stoppedEarly) throw new Error(SCHEDULE_TURN_STOPPED_EARLY);
      if (result.canceled) {
        throw new Error(`Scheduled agent ${agent.id} was canceled`);
      }
      if (waitResult.permission) {
        throw new Error(
          `Scheduled agent ${agent.id} is waiting for permission${waitingFor(waitResult.permission)}`,
        );
      }
      if (waitResult.status === "error") {
        throw new Error(waitResult.lastMessage ?? `Scheduled agent ${agent.id} failed`);
      }
      const timelineText = curateAgentActivity(result.timeline);
      return {
        agentId: agent.id,
        outsideContent: mayHaveReadOutsideContent(result.timeline),
        output: buildRunOutput({
          output: waitResult.lastMessage ?? null,
          timelineText,
          finalText: result.finalText,
        }),
      };
    } finally {
      if (agentId && this.scheduledPushTargets.get(agentId)?.runId === runId)
        this.scheduledPushTargets.delete(agentId);
      await this.archiveFinishedRunArtifacts({
        scheduleId: schedule.id,
        runId,
        config,
        agentId,
        workspace,
      });
    }
  }

  private async createScheduleRunWorkspace(
    config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
    prompt: string,
  ): Promise<PersistedWorkspaceRecord> {
    const firstAgentContext = { prompt };
    switch (config.isolation ?? "local") {
      case "local":
        return this.createDirectoryWorkspace({ cwd: config.cwd, firstAgentContext });
      case "worktree":
        return (await this.createPaseoWorktreeWorkspace({ cwd: config.cwd, firstAgentContext }))
          .workspace;
    }
  }

  /**
   * A saved model that has retired runs on its replacement. The saved schedule is left as written;
   * the host says so once per schedule and model so the log is not repeated every run.
   */
  private async retiredModelOverride(
    scheduleId: string,
    config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
  ): Promise<{ model?: string }> {
    if (!config.model || !this.resolveModelRetirement) return {};
    let retirement: ModelRetirement | null = null;
    try {
      retirement = await this.resolveModelRetirement(config.provider, config.model);
    } catch {
      return {};
    }
    if (!retirement?.to) return {};
    const key = `${scheduleId}:${retirement.from}`;
    if (!this.announcedRetirements.has(key)) {
      this.announcedRetirements.add(key);
      this.logger.info(
        { scheduleId, from: retirement.from, to: retirement.to, retiresAt: retirement.retiresAt },
        "Schedule model retired; running on its replacement",
      );
    }
    return { model: retirement.to };
  }

  private async assertNewAgentCwdDirectory(cwd: string): Promise<void> {
    try {
      const stats = await stat(cwd);
      if (!stats.isDirectory()) {
        throw new ScheduleTargetGoneError(`Working directory ${cwd} is not a directory`);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new ScheduleTargetGoneError(`Working directory ${cwd} no longer exists`);
      }
      throw error;
    }
  }
}

function buildScheduleAgentConfig(
  config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
): AgentSessionConfig {
  return {
    provider: config.provider,
    cwd: config.cwd,
    modeId: config.modeId,
    model: config.model,
    thinkingOptionId: config.thinkingOptionId,
    title: config.title,
    // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01.
    providerOptions: foldFeatureValues(config).providerOptions,
    systemPrompt: config.systemPrompt,
    mcpServers: config.mcpServers as AgentSessionConfig["mcpServers"],
  };
}

function resolveScheduleAgentTitle(
  config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
  prompt: string,
): string {
  return (
    resolveCreateAgentTitles({
      configTitle: config.title,
      initialPrompt: prompt,
    }).provisionalTitle ?? ""
  );
}

function formatScheduleProviderModel(
  config: Extract<ScheduleTarget, { type: "new-agent" }>["config"],
): string {
  return formatProviderModel(config.provider, config.model);
}

function withDeviceOwner(
  current: readonly string[] | undefined,
  added: string | undefined,
): { deviceOwners?: string[] } {
  if (!added) return current ? { deviceOwners: [...current] } : {};
  return { deviceOwners: [...new Set([...(current ?? []), added])].slice(-64) };
}
