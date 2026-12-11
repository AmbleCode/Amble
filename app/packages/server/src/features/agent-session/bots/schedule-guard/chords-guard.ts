import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { ScheduleCadence, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { assertCadenceAllowed } from "./cadence-floor.js";
import { resolveScheduleGuardConfig } from "./config.js";
import type { ScheduleGuardConfig } from "./contracts.js";
import { createCadenceFloorPorts } from "./default-ports.js";
import { assertEnabledCapAllowed, countEnabledSchedules } from "./enabled-cap.js";
import {
  INITIAL_FAILURE_STREAK,
  parseFailureStreakState,
  recordRunOutcome,
  type FailureStreakState,
} from "./failure-fatigue.js";
import { resolveMissedWindow } from "./missed-window.js";
import {
  beatSweeper,
  type SweeperHeartbeatRecord,
  type SweeperHeartbeatStore,
} from "./sweeper-heartbeat.js";
import type { BotsRunAuditService } from "../run-audit/index.js";
import { writeJsonFileAtomic } from "../../../../server/atomic-file.js";
import { computeNextRunAt } from "../../../../server/schedule/cron.js";

const RESPONSIBILITY_PREFIX = RESPONSIBILITY_ID_PREFIX;

/** Who asked for a manual run. Supplied by host code, never by a tool argument or prompt. */
export type ManualRunInitiator = "person" | "agent" | "webhook";

/** What `ScheduleService` needs from Chords schedule policy. Injected; absent = ordinary behavior. */
export interface ScheduleChordsGuard {
  /** Throws `ScheduleGuardError` when a new Chords schedule is below the floor or over the cap. */
  assertCreate(input: {
    cadence: ScheduleCadence;
    target: StoredSchedule["target"];
    schedules: readonly StoredSchedule[];
    excludeScheduleId?: string;
  }): Promise<void>;
  /** Re-checks the merged cadence of an edited Chords schedule. Never run on load. */
  assertUpdate(schedule: StoredSchedule): Promise<void>;
  /** Cap check for re-enabling a paused Chords schedule. */
  assertResume(schedule: StoredSchedule, schedules: readonly StoredSchedule[]): Promise<void>;
  /** After a committed resume: a fresh failure streak. */
  resumed(schedule: StoredSchedule): Promise<void>;
  /**
   * A recurring window older than the tolerance is skipped, never replayed. A window the host
   * could not dispatch (busy or paused, see `deferred`) is never missed, and a one-shot always
   * runs, late if need be.
   */
  resolveMissed(schedule: StoredSchedule, now: Date): Promise<{ nextRunAt: Date } | null>;
  /** One notice in the bot's conversation for a batch of skipped windows (not one per slot). */
  skippedWindow(
    schedule: StoredSchedule,
    info: { scheduledFor: string; nextRunAt: string },
  ): Promise<void>;
  /** The host could not dispatch this occurrence yet; waiting is not a missed window. */
  deferred(schedule: StoredSchedule): void;
  /** A claimed run went back to waiting: close its audit entry and keep it out of the missed window. */
  runDeferred(schedule: StoredSchedule, runId: string): Promise<void>;
  /** Drop per-schedule guard state when the schedule is deleted. */
  forget(scheduleId: string): Promise<void>;
  /**
   * Audit start row. Rejecting means the run must not start; an audit-store failure rejects
   * with `BOT_RUN_AUDIT_UNAVAILABLE` and is not counted as a schedule failure.
   */
  beforeRun(
    schedule: StoredSchedule,
    runId: string,
    run: { manual: boolean; initiator?: ManualRunInitiator },
  ): Promise<void>;
  /** Failure fatigue (scheduled runs only) and the audit failure row. Never throws. */
  afterRun(
    schedule: StoredSchedule,
    runId: string,
    run: { manual: boolean; outcome: "succeeded" | "failed"; error: string | null },
  ): Promise<{ pause: boolean }>;
  /** Sweeper heartbeat, once per tick. Never throws. */
  tick(now: Date): Promise<void>;
}

export interface ChordsSchedulePolicyRecord {
  /** Schedules that existed before the guard was installed; policy limits never apply to them. */
  exemptScheduleIds: string[];
}

export interface ChordsScheduleGuardStore {
  streaks: {
    load(): Promise<Record<string, unknown>>;
    save(streaks: Record<string, FailureStreakState>): Promise<void>;
  };
  heartbeat: SweeperHeartbeatStore;
  /** Optional so an in-memory test store can omit grandfathering. */
  policy?: {
    load(): Promise<ChordsSchedulePolicyRecord | null>;
    save(policy: ChordsSchedulePolicyRecord): Promise<void>;
  };
}

/** Sidecar JSON next to the guard state; the protocol schedule shape is unchanged. */
export function createFileChordsScheduleGuardStore(directory: string): ChordsScheduleGuardStore {
  const streakFile = path.join(directory, "failure-streaks.json");
  const beatFile = path.join(directory, "sweeper-heartbeat.json");
  const policyFile = path.join(directory, "policy.json");
  async function read(file: string): Promise<unknown | null> {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  return {
    streaks: {
      async load() {
        const value = await read(streakFile);
        return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
      },
      async save(streaks) {
        await fs.mkdir(directory, { recursive: true });
        await writeJsonFileAtomic(streakFile, streaks);
      },
    },
    heartbeat: {
      async load() {
        const value = (await read(beatFile)) as Partial<SweeperHeartbeatRecord> | null;
        return value &&
          typeof value.lastSweepAt === "string" &&
          typeof value.sweepCount === "number"
          ? { lastSweepAt: value.lastSweepAt, sweepCount: value.sweepCount }
          : null;
      },
      async save(record) {
        await fs.mkdir(directory, { recursive: true });
        await writeJsonFileAtomic(beatFile, record);
      },
    },
    policy: {
      async load() {
        const value = (await read(policyFile)) as Partial<ChordsSchedulePolicyRecord> | null;
        return value && Array.isArray(value.exemptScheduleIds)
          ? {
              exemptScheduleIds: value.exemptScheduleIds.filter(
                (id): id is string => typeof id === "string",
              ),
            }
          : null;
      },
      async save(policy) {
        await fs.mkdir(directory, { recursive: true });
        await writeJsonFileAtomic(policyFile, policy);
      },
    },
  };
}

export interface ChordsScheduleGuardOptions {
  /** Membership owner (`BotsRuntimeService.isBotAgent`). Unreadable = not a Chords agent. */
  isChordsAgent(agentId: string): Promise<boolean>;
  store: ChordsScheduleGuardStore;
  /** Visible notice in the bot's own conversation (first failure, auto-pause). */
  notify(agentId: string, text: string): Promise<void>;
  audit?: Pick<BotsRunAuditService, "startRun" | "failRun">;
  config?: Partial<ScheduleGuardConfig>;
  now?: () => Date;
  /**
   * Schedules that already existed when the host first installed the guard. They keep running
   * exactly as before (cadence, cap on resume, missed windows and failure fatigue do not apply);
   * only their run audit rows are added. Persist them on first install so a restart does not
   * grandfather schedules created later.
   */
  grandfatheredScheduleIds?: readonly string[];
}

export function createChordsScheduleGuard(
  options: ChordsScheduleGuardOptions,
): ScheduleChordsGuard {
  const config = resolveScheduleGuardConfig(options.config);
  const now = options.now ?? (() => new Date());
  const ports = createCadenceFloorPorts();
  /** Schedule run id -> audit run id, for the matching failure row. */
  const auditRuns = new Map<string, string>();
  /** Runs that failed only because the audit store was unavailable; never counted as failures. */
  const auditUnavailableRuns = new Set<string>();
  let auditNoticeSent = false;
  /** Schedule id -> the overdue cursor the host could not dispatch. */
  const deferredSlots = new Map<string, string>();
  let streakWrite: Promise<unknown> = Promise.resolve();

  const isResponsibility = (schedule: { id: string }) =>
    schedule.id.startsWith(RESPONSIBILITY_PREFIX);

  /** The schedules that existed before the guard was first installed. */
  let exemptScheduleIds: Set<string> | null = null;
  let policyReady: Promise<void> | null = null;
  function ensurePolicy(): Promise<void> {
    policyReady ??= (async () => {
      let stored: ChordsSchedulePolicyRecord | null = null;
      try {
        stored = (await options.store.policy?.load()) ?? null;
      } catch {
        // An unreadable policy file is treated as a first install; guards still work this run.
      }
      if (!stored) {
        stored = {
          exemptScheduleIds: [...new Set(options.grandfatheredScheduleIds ?? [])],
        };
        try {
          await options.store.policy?.save(stored);
        } catch {
          // Keep the in-memory exemptions; a later restart may grandfather more schedules.
        }
      }
      exemptScheduleIds = new Set(stored.exemptScheduleIds);
    })();
    return policyReady;
  }

  /** A Chords agent schedule; responsibility wakes keep their own owner. */
  async function isChordsMember(schedule: {
    id?: string;
    target: StoredSchedule["target"];
  }): Promise<boolean> {
    if (schedule.target.type !== "agent") return false;
    if (schedule.id && isResponsibility({ id: schedule.id })) return false;
    try {
      return await options.isChordsAgent(schedule.target.agentId);
    } catch {
      return false;
    }
  }

  /** A schedule that existed at install is never subject to a policy limit. */
  async function isExempt(schedule: { id: string }): Promise<boolean> {
    await ensurePolicy();
    return exemptScheduleIds?.has(schedule.id) === true;
  }

  /** Policy subject: a Chords member created after the guard was installed. */
  async function isGuarded(schedule: {
    id?: string;
    target: StoredSchedule["target"];
  }): Promise<boolean> {
    await ensurePolicy();
    if (schedule.id && exemptScheduleIds?.has(schedule.id)) return false;
    return isChordsMember(schedule);
  }

  async function chordsMemberIds(schedules: readonly StoredSchedule[]): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const schedule of schedules) if (await isChordsMember(schedule)) ids.add(schedule.id);
    return ids;
  }

  async function assertCap(schedules: readonly StoredSchedule[], excludeScheduleId?: string) {
    // Every enabled Chords schedule counts toward the cap, including grandfathered ones, so new
    // schedules cannot push the owner past it. Counting never rejects an existing schedule.
    const members = await chordsMemberIds(schedules);
    assertEnabledCapAllowed({
      otherEnabledCount: countEnabledSchedules({
        schedules,
        excludeScheduleId,
        isOwnedChordsSchedule: (schedule) => members.has(schedule.id),
      }),
      limit: config.maxEnabledPerOwner,
    });
  }

  async function applyStreakChange(change: (streaks: Record<string, FailureStreakState>) => void) {
    const raw = await options.store.streaks.load();
    const streaks: Record<string, FailureStreakState> = {};
    for (const [id, value] of Object.entries(raw)) {
      try {
        streaks[id] = parseFailureStreakState(value);
      } catch {
        streaks[id] = INITIAL_FAILURE_STREAK;
      }
    }
    change(streaks);
    await options.store.streaks.save(streaks);
  }

  /** Writes are serialized so concurrent run settlements cannot lose a count. */
  function mutateStreaks(change: (streaks: Record<string, FailureStreakState>) => void) {
    const run = streakWrite.then(() => applyStreakChange(change));
    streakWrite = run.catch(() => undefined);
    return run;
  }

  // Persist the first-install exemption list at startup, before any schedule can be created.
  void ensurePolicy();

  return {
    async assertCreate(input) {
      if (!(await isChordsMember({ target: input.target }))) return;
      // Replacing a schedule that predates the guard is an edit of that schedule, not a new one.
      if (input.excludeScheduleId && (await isExempt({ id: input.excludeScheduleId }))) return;
      assertCadenceAllowed({
        cadence: input.cadence,
        floorMs: config.minIntervalMs,
        now: now(),
        ports,
      });
      await assertCap(input.schedules, input.excludeScheduleId);
    },
    async assertUpdate(schedule) {
      if (!(await isGuarded(schedule))) return;
      assertCadenceAllowed({
        cadence: schedule.cadence,
        floorMs: config.minIntervalMs,
        now: now(),
        ports,
      });
    },
    async assertResume(schedule, schedules) {
      if (!(await isGuarded(schedule))) return;
      await assertCap(schedules, schedule.id);
    },
    async resumed(schedule) {
      if (!(await isGuarded(schedule))) return;
      await mutateStreaks((streaks) => {
        delete streaks[schedule.id];
      }).catch(() => undefined);
    },
    async resolveMissed(schedule, at) {
      if (!schedule.nextRunAt || schedule.cadence.type === "at") return null;
      if (deferredSlots.get(schedule.id) === schedule.nextRunAt) return null;
      if (!(await isGuarded(schedule))) return null;
      const result = resolveMissedWindow({
        dueAt: new Date(schedule.nextRunAt),
        now: at,
        toleranceMs: config.missedWindowToleranceMs,
        cadence: schedule.cadence,
        computeNextRunAt,
      });
      return result.status === "skipped" && result.nextRunAt
        ? { nextRunAt: result.nextRunAt }
        : null;
    },
    async skippedWindow(schedule, info) {
      if (schedule.target.type !== "agent") return;
      await options.notify(
        schedule.target.agentId,
        `A scheduled run was skipped because its window passed while the host could not run it (due ${info.scheduledFor}). It was not replayed; the next run is ${info.nextRunAt}. See the schedule's run history.`,
      );
    },
    deferred(schedule) {
      if (schedule.nextRunAt) deferredSlots.set(schedule.id, schedule.nextRunAt);
    },
    async runDeferred(schedule, runId) {
      const slot = schedule.nextRunAt;
      if (slot) deferredSlots.set(schedule.id, slot);
      auditUnavailableRuns.delete(runId);
      const auditRunId = auditRuns.get(runId);
      auditRuns.delete(runId);
      if (auditRunId) {
        await options.audit
          ?.failRun(auditRunId, "deferred: the bot was busy; the run will be retried")
          .catch(() => undefined);
      }
    },
    async forget(scheduleId) {
      deferredSlots.delete(scheduleId);
      await mutateStreaks((streaks) => {
        delete streaks[scheduleId];
      });
    },
    async beforeRun(schedule, runId, run) {
      if (schedule.target.type !== "agent" || !options.audit) return;
      // Audit covers every Chords run, including schedules grandfathered out of policy limits.
      if (!isResponsibility(schedule) && !(await isChordsMember(schedule))) return;
      let kind: "person" | "agent" | "webhook" | "responsibility" | "schedule" = "schedule";
      if (run.manual) kind = run.initiator ?? "person";
      else if (isResponsibility(schedule)) kind = "responsibility";
      // Initiator kind comes from this host code path only; never from the schedule prompt or a tool.
      let auditRunId: string;
      try {
        auditRunId = await options.audit.startRun({
          botId: schedule.target.agentId,
          initiator: { kind, sourceId: schedule.id },
          action: "schedule.run",
        });
      } catch (error) {
        // The start row must precede the action, so the run fails; the bot did nothing wrong.
        auditUnavailableRuns.add(runId);
        throw error;
      }
      auditNoticeSent = false;
      deferredSlots.delete(schedule.id);
      auditRuns.set(runId, auditRunId);
    },
    async afterRun(schedule, runId, run) {
      const auditRunId = auditRuns.get(runId);
      auditRuns.delete(runId);
      if (auditRunId && run.outcome === "failed") {
        await options.audit?.failRun(auditRunId, run.error ?? "run failed").catch(() => undefined);
      }
      if (auditUnavailableRuns.delete(runId)) {
        if (!auditNoticeSent && schedule.target.type === "agent") {
          auditNoticeSent = true;
          await options
            .notify(
              schedule.target.agentId,
              "A scheduled run did not start because the run audit could not be written. Check the host's disk space and the bot/audit folder.",
            )
            .catch(() => undefined);
        }
        return { pause: false };
      }
      if (
        run.manual ||
        schedule.target.type !== "agent" ||
        (run.outcome === "failed" && run.error === "SCHEDULE_RUN_CANCELED")
      )
        return { pause: false };
      try {
        // Failure fatigue pauses; it never applies to a schedule that predates the guard.
        if (!(await isChordsMember(schedule)) || (await isExempt(schedule)))
          return { pause: false };
        const outcome: { decision: ReturnType<typeof recordRunOutcome>["decision"] } = {
          decision: { action: "none" },
        };
        await mutateStreaks((streaks) => {
          const result = recordRunOutcome({
            state: streaks[schedule.id] ?? INITIAL_FAILURE_STREAK,
            outcome: run.outcome,
            pauseThreshold: config.failurePauseThreshold,
          });
          outcome.decision = result.decision;
          if (result.state.consecutiveFailures === 0) delete streaks[schedule.id];
          else streaks[schedule.id] = result.state;
        });
        const agentId = schedule.target.agentId;
        const { decision } = outcome;
        if (decision.action === "notify-first-failure") {
          await options
            .notify(agentId, "A scheduled run failed. The schedule keeps running; check its logs.")
            .catch(() => undefined);
        } else if (decision.action === "auto-pause") {
          // One notice, at the threshold; a failed pause is retried on later failures without it.
          if (decision.consecutiveFailures === config.failurePauseThreshold) {
            await options
              .notify(
                agentId,
                `This schedule was paused after ${config.failurePauseThreshold} failed runs in a row. Resume it after fixing the cause.`,
              )
              .catch(() => undefined);
          }
          return { pause: true };
        }
      } catch {
        // Policy bookkeeping never changes how the canonical run settled.
      }
      return { pause: false };
    },
    async tick(at) {
      // beatSweeper returns a failed save instead of throwing; the tick never depends on it.
      await beatSweeper({ store: options.store.heartbeat, now: at });
    },
  };
}
