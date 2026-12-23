import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import type {
  CreateScheduleInput,
  ScheduleCadence,
  ScheduleRun,
  ScheduleRunOn,
  ScheduleTarget,
  StoredSchedule,
} from "@getpaseo/protocol/schedule/types";
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import type { AgentInitializationAdmission } from "../../../../server/agent/agent-manager.js";
import type { AgentRunOptions } from "../../../../server/agent/agent-sdk-types.js";
import type { StartAgentRunOptions } from "../../../../server/agent/agent-prompt.js";
import type { ManualRunInitiator, ScheduleChordsGuard } from "./chords-guard.js";
import { routineChecklist, type RoutineChecklist } from "../routine-checklist/index.js";
import {
  AWAY_OUTPUT,
  composeBriefFacts,
  isChiefRun,
  withBriefChoices,
  type BriefAgent,
} from "../morning-brief/index.js";

const RESPONSIBILITY_SCHEDULE_PREFIX = RESPONSIBILITY_ID_PREFIX;

/**
 * COMPAT(chordsScheduleGuard): a skipped missed window is kept in run history as a `failed` entry
 * with this error prefix, because the wire run status set cannot grow. It is not a run: it never
 * counts toward `maxRuns` or failure fatigue.
 */
const SKIPPED_WINDOW_PREFIX = "SCHEDULE_WINDOW_SKIPPED";

export const isSkippedWindowRun = (run: ScheduleRun): boolean =>
  run.status === "failed" && run.error?.startsWith(SKIPPED_WINDOW_PREFIX) === true;

export const isResponsibilitySchedule = (id: string): boolean =>
  id.startsWith(RESPONSIBILITY_SCHEDULE_PREFIX);

export class ScheduleDeferredError extends Error {
  constructor() {
    super("SCHEDULE_TARGET_DEFERRED");
  }
}

export interface ScheduleResponsibilityLease {
  /** Trusted original-principal continuation metadata; never a wire schedule field. */
  runOptions?: Pick<AgentRunOptions, "restartPrincipalId" | "isRestartRecovery">;
  initializationAdmission: AgentInitializationAdmission;
  assertAdmissionCurrent(): Promise<void>;
  assertCanRun(): void;
  settled(outcome: "succeeded" | "failed"): Promise<void>;
  deferred?(): Promise<void>;
  release(): void;
}

export interface ScheduleResponsibilityAdmission {
  beforeClaim(schedule: StoredSchedule): Promise<"run" | "defer">;
  begin(schedule: StoredSchedule, runId: string): Promise<ScheduleResponsibilityLease>;
  failed?(schedule: StoredSchedule, runId: string): Promise<void>;
}

/** Trusted host composition: Bot learns how its own wakes ended; nothing here dispatches. */
export interface ScheduleBotsWakeObserver {
  failed(agentId: string, error: string): Promise<void>;
  succeeded(agentId: string): void;
  /** An owner-initiated Run now is an explicit retry. */
  manual(agentId: string): void;
}

export interface ScheduleBotsCoordinatorHost {
  readonly logger: Logger;
  isTargetBusy(schedule: StoredSchedule): boolean;
  listSchedules(): Promise<StoredSchedule[]>;
  /** True after 14 days without a person on this computer. */
  personAway(): Promise<boolean>;
  /** Live conversations, Bots or not, with what each waits on. */
  listAgents(): BriefAgent[];
  createReservedSchedule(
    id: string,
    requestDigest: string,
    record: Omit<StoredSchedule, "id">,
    assertCurrent: () => void,
  ): Promise<StoredSchedule>;
  buildScheduleRecord(
    input: CreateScheduleInput,
    fields: { name: string | null; prompt: string; target: ScheduleTarget },
  ): Omit<StoredSchedule, "id">;
  normalizePrompt(prompt: string, taskMode?: PromptTaskMode): string;
  validateCadence(cadence: ScheduleCadence): void;
  pauseSchedule(id: string): Promise<StoredSchedule>;
}

export interface SkippedScheduleWindow {
  schedule: StoredSchedule;
  scheduledFor: string;
  nextRunAt: string;
  newBatch: boolean;
}

/**
 * Coordinates Amble Bots runtime admission, responsibility wake leases, and Chords
 * schedule guard policies on top of `ScheduleService`.
 */
export class ScheduleBotsCoordinator {
  private responsibilityAdmission?: ScheduleResponsibilityAdmission;
  private readonly responsibilityLeases = new Map<string, ScheduleResponsibilityLease>();
  private botAdmission?: (agentId: string) => Promise<"run" | "defer" | "ordinary">;
  private chordsGuard?: ScheduleChordsGuard;
  private botWakeObserver?: ScheduleBotsWakeObserver;
  /** The enabled-cap check is list-then-create, so Chords creates run one at a time. */
  private chordsCreateTail: Promise<unknown> = Promise.resolve();

  constructor(private readonly host: ScheduleBotsCoordinatorHost) {}

  setResponsibilityAdmission(admission: ScheduleResponsibilityAdmission): void {
    this.responsibilityAdmission = admission;
  }

  /** Trusted host composition; no schedule record can supply its own authority. */
  setBotAdmission(admission: (agentId: string) => Promise<"run" | "defer" | "ordinary">): void {
    this.botAdmission = admission;
  }

  /**
   * The checklist for a Bot's run of an instruction written as a list, else null. It only adds
   * text to the run's prompt and output, so a failed Bot lookup means no checklist.
   */
  async routineChecklist(agentId: string, instruction: string): Promise<RoutineChecklist | null> {
    const checklist = routineChecklist(instruction);
    if (!checklist || !this.botAdmission) return null;
    const verdict = await this.botAdmission(agentId).catch(() => "ordinary" as const);
    return verdict === "ordinary" ? null : checklist;
  }

  /**
   * A Bot's morning brief also carries what is waiting across the person's Bots, for this run
   * only. Anything that cannot be read leaves the brief as written.
   */
  async withMorningBrief(
    asWritten: { schedule: StoredSchedule; outsideContent: boolean },
    now: Date,
    manual = false,
  ): Promise<{ schedule: StoredSchedule; outsideContent: boolean; skipped?: string }> {
    const { schedule } = asWritten;
    const admit = this.botAdmission;
    if (!admit || !isChiefRun(schedule) || schedule.target.type !== "agent") return asWritten;
    const isBot = async (agentId: string) =>
      (await admit(agentId).catch(() => "ordinary" as const)) !== "ordinary";
    try {
      if (!(await isBot(schedule.target.agentId))) return asWritten;
      // A person pressing Run now is not away.
      if (!manual && (await this.host.personAway())) return { ...asWritten, skipped: AWAY_OUTPUT };
      const schedules = await this.host.listSchedules();
      const scheduled = new Set(
        schedules.flatMap((entry) => (entry.target.type === "agent" ? [entry.target.agentId] : [])),
      );
      const candidates = this.host
        .listAgents()
        .filter((agent) => agent.waiting.length || agent.working || scheduled.has(agent.agentId));
      const agents: BriefAgent[] = [];
      for (const agent of candidates) {
        // The brief's own run is not news to itself.
        if (!(await isBot(agent.agentId))) continue;
        agents.push(
          agent.agentId === schedule.target.agentId ? { ...agent, working: false } : agent,
        );
      }
      const brief = withBriefChoices(schedule, schedules);
      const facts = composeBriefFacts({ brief, schedules, agents, now });
      return {
        schedule: { ...schedule, prompt: `${schedule.prompt}\n\n${facts.text}` },
        outsideContent: asWritten.outsideContent || facts.outsideContent,
      };
    } catch (error) {
      this.host.logger.warn(
        { err: error, scheduleId: schedule.id },
        "The morning brief ran without its list of what is waiting",
      );
      return asWritten;
    }
  }

  /**
   * COMPAT(chordsScheduleGuard): trusted host composition. Cadence floor, enabled cap, missed-window
   * skip and failure fatigue apply to Chords agent schedules only, and are checked on
   * create/update/resume, never on load, so stored schedules keep working.
   */
  setChordsGuard(guard: ScheduleChordsGuard): void {
    this.chordsGuard = guard;
  }

  setBotWakeObserver(observer: ScheduleBotsWakeObserver): void {
    this.botWakeObserver = observer;
  }

  /** Host-only exact-ID reservation, never the generic public schedule create/upsert route. */
  async reserveResponsibilityWake(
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
    const cadence = { type: "at" as const, at: input.at };
    this.host.validateCadence(cadence);
    assertCurrent();
    return this.host.createReservedSchedule(
      input.id,
      input.requestDigest,
      this.host.buildScheduleRecord(
        {
          prompt: input.prompt,
          cadence,
          target: { type: "agent", agentId: input.agentId },
          ...(input.runOn ? { runOn: input.runOn } : {}),
          maxRuns: 1,
          runOnCreate: false,
        },
        {
          name: null,
          prompt: this.host.normalizePrompt(input.prompt),
          target: { type: "agent", agentId: input.agentId },
        },
      ),
      assertCurrent,
    );
  }

  assertMutable(id: string): void {
    if (isResponsibilitySchedule(id)) {
      throw new Error("SCHEDULE_RESPONSIBILITY_CONTROL_REQUIRED");
    }
  }

  serializeCreate<T>(input: CreateScheduleInput, run: () => Promise<T>): Promise<T> {
    if (!this.chordsGuard || input.target.type !== "agent") return run();
    const next = this.chordsCreateTail.then(run, run);
    this.chordsCreateTail = next.catch(() => undefined);
    return next;
  }

  async assertCreate(input: CreateScheduleInput, replacing?: string): Promise<void> {
    if (!this.chordsGuard || input.target.type !== "agent") return;
    await this.chordsGuard.assertCreate({
      cadence: input.cadence,
      target: input.target,
      schedules: await this.host.listSchedules(),
      ...(replacing ? { excludeScheduleId: replacing } : {}),
    });
  }

  async assertCreateOrReplace(input: CreateScheduleInput, name: string | null): Promise<void> {
    await this.assertCreate(
      input,
      name === null || input.target.type !== "agent"
        ? undefined
        : (await this.host.listSchedules()).find(
            (entry) =>
              entry.name === name &&
              entry.status !== "completed" &&
              entry.target.type === "agent" &&
              entry.target.agentId === (input.target as { agentId: string }).agentId,
          )?.id,
    );
  }

  async assertResume(
    schedule: StoredSchedule,
    schedules: readonly StoredSchedule[],
  ): Promise<void> {
    await this.chordsGuard?.assertResume(schedule, schedules);
  }

  async resumed(schedule: StoredSchedule): Promise<void> {
    await this.chordsGuard?.resumed(schedule);
  }

  async assertUpdate(schedule: StoredSchedule): Promise<void> {
    await this.chordsGuard?.assertUpdate(schedule);
  }

  async forget(scheduleId: string): Promise<void> {
    await this.chordsGuard?.forget(scheduleId).catch(() => undefined);
  }

  async tick(now: Date): Promise<void> {
    await this.chordsGuard?.tick(now).catch(() => undefined);
  }

  async allowsBotDispatch(schedule: StoredSchedule): Promise<boolean> {
    if (schedule.target.type !== "agent" || !this.botAdmission) return true;
    try {
      return (await this.botAdmission(schedule.target.agentId)) !== "defer";
    } catch {
      this.host.logger.warn(
        { code: "BOT_RUNTIME_UNAVAILABLE", scheduleId: schedule.id },
        "Bots scheduled work is deferred",
      );
      return false;
    }
  }

  async allowsDueDispatch(schedule: StoredSchedule): Promise<boolean> {
    if (this.host.isTargetBusy(schedule)) return false;
    if (!isResponsibilitySchedule(schedule.id)) return true;
    if (!this.responsibilityAdmission) return false;
    try {
      return (
        (await this.responsibilityAdmission.beforeClaim(schedule)) === "run" &&
        !this.host.isTargetBusy(schedule)
      );
    } catch {
      return false;
    }
  }

  noteDeferred(schedule: StoredSchedule): void {
    this.chordsGuard?.deferred(schedule);
  }

  /**
   * COMPAT(chordsScheduleGuard): a Chords window missed by more than the tolerance is skipped,
   * never silently: it is kept in run history and the bot's conversation gets one notice per
   * batch of consecutive skips.
   */
  async resolveMissedWindow(
    schedule: StoredSchedule,
    now: Date,
  ): Promise<SkippedScheduleWindow | null> {
    const missed = await this.chordsGuard?.resolveMissed(schedule, now);
    if (!missed || !schedule.nextRunAt) return null;
    const nextRunAt = missed.nextRunAt.toISOString();
    const scheduledFor = schedule.nextRunAt;
    const lastRun = schedule.runs[schedule.runs.length - 1];
    const skippedRun: ScheduleRun = {
      id: randomUUID(),
      scheduledFor,
      startedAt: now.toISOString(),
      endedAt: now.toISOString(),
      status: "failed",
      agentId: null,
      output: null,
      error: `${SKIPPED_WINDOW_PREFIX}: the window due ${scheduledFor} was missed and not run; next run ${nextRunAt}`,
    };
    const updated: StoredSchedule = {
      ...schedule,
      nextRunAt,
      updatedAt: now.toISOString(),
      runs: [...schedule.runs, skippedRun],
    };
    return {
      schedule: updated,
      scheduledFor,
      nextRunAt,
      newBatch: !(lastRun && isSkippedWindowRun(lastRun)),
    };
  }

  async notifySkippedWindow(skip: SkippedScheduleWindow | null): Promise<void> {
    if (!skip?.newBatch) return;
    await this.chordsGuard
      ?.skippedWindow(skip.schedule, {
        scheduledFor: skip.scheduledFor,
        nextRunAt: skip.nextRunAt,
      })
      .catch(() => undefined);
  }

  async beforeRun(
    schedule: StoredSchedule,
    runId: string,
    run: { manual: boolean; initiator?: ManualRunInitiator },
  ): Promise<void> {
    await this.chordsGuard?.beforeRun(schedule, runId, run);
    await this.admitResponsibilityRun(schedule, runId);
  }

  private async admitResponsibilityRun(schedule: StoredSchedule, runId: string): Promise<void> {
    if (!isResponsibilitySchedule(schedule.id)) return;
    if (!this.responsibilityAdmission) throw new ScheduleDeferredError();
    if (this.host.isTargetBusy(schedule)) throw new ScheduleDeferredError();
    const lease = await this.responsibilityAdmission.begin(schedule, runId);
    this.responsibilityLeases.set(runId, lease);
    lease.assertCanRun();
    if (this.host.isTargetBusy(schedule)) throw new ScheduleDeferredError();
  }

  async acquireExecutionLease(
    scheduleId: string,
    runId: string,
  ): Promise<ScheduleResponsibilityLease | undefined> {
    const lease = this.responsibilityLeases.get(runId);
    if (isResponsibilitySchedule(scheduleId) && !lease) {
      throw new Error("SCHEDULE_RESPONSIBILITY_ADMISSION_REQUIRED");
    }
    await this.recheckLease(lease);
    return lease;
  }

  async recheckLease(lease: ScheduleResponsibilityLease | undefined): Promise<void> {
    await lease?.assertAdmissionCurrent();
    lease?.assertCanRun();
  }

  async existingAgentDispatchOptions(
    agentId: string,
  ): Promise<Pick<StartAgentRunOptions, "replaceRunning" | "activeTurnBehavior">> {
    const admission = await this.botAdmission?.(agentId);
    if (admission === "defer") throw new Error("BOT_RUNTIME_PAUSED");
    if (admission === undefined || admission === "ordinary") {
      return { replaceRunning: true, activeTurnBehavior: "steer" };
    }
    return { replaceRunning: false };
  }

  /** Observer faults never change how the canonical run settles. */
  async observeWake(
    schedule: StoredSchedule,
    outcome: { failed: string } | "succeeded" | "manual",
  ): Promise<void> {
    const observer = this.botWakeObserver;
    if (!observer || schedule.target.type !== "agent") return;
    const agentId = schedule.target.agentId;
    try {
      if (outcome === "succeeded") observer.succeeded(agentId);
      else if (outcome === "manual") observer.manual(agentId);
      else await observer.failed(agentId, outcome.failed);
    } catch (error) {
      this.host.logger.warn(
        { err: error, code: "BOT_RUNTIME_UNAVAILABLE", scheduleId: schedule.id },
        "Bots wake outcome could not be recorded",
      );
    }
  }

  async handleRunDeferred(scheduleWithRun: StoredSchedule, runId: string): Promise<void> {
    await this.responsibilityLeases.get(runId)?.deferred?.();
    await this.chordsGuard?.runDeferred(scheduleWithRun, runId).catch(() => undefined);
  }

  async handleRunFailed(
    scheduleWithRun: StoredSchedule,
    runId: string,
    errorMessage: string,
  ): Promise<void> {
    // Before settlement, so a responsibility's recovery notice can name the hold.
    await this.observeWake(scheduleWithRun, { failed: errorMessage });
    await this.responsibilityLeases.get(runId)?.settled("failed");
    if (isResponsibilitySchedule(scheduleWithRun.id) && !this.responsibilityLeases.has(runId)) {
      await this.responsibilityAdmission?.failed?.(scheduleWithRun, runId);
    }
  }

  async handleRunSucceeded(scheduleWithRun: StoredSchedule, runId: string): Promise<void> {
    await this.observeWake(scheduleWithRun, "succeeded");
    // A metadata settlement failure cannot rewrite a committed provider
    // success or issue a contradictory failed receipt for the same run.
    await this.responsibilityLeases.get(runId)?.settled("succeeded");
  }

  releaseLease(runId: string): void {
    this.responsibilityLeases.get(runId)?.release();
    this.responsibilityLeases.delete(runId);
  }

  /** Failure fatigue and the audit failure row; faults never change the settled run. */
  async settleRun(
    schedule: StoredSchedule,
    params: {
      runId: string;
      status: "succeeded" | "failed";
      error: string | null;
      manual: boolean;
    },
  ): Promise<void> {
    if (!this.chordsGuard) return;
    try {
      const { pause } = await this.chordsGuard.afterRun(schedule, params.runId, {
        manual: params.manual,
        outcome: params.status,
        error: params.error,
      });
      if (pause && schedule.status === "active") await this.host.pauseSchedule(schedule.id);
    } catch (error) {
      this.host.logger.warn(
        { err: error, scheduleId: schedule.id },
        "Chords schedule guard failed",
      );
    }
  }

  stop(): void {
    for (const lease of this.responsibilityLeases.values()) lease.release();
    this.responsibilityLeases.clear();
  }
}
