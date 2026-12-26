// Moving what a Bot keeps on a computer to the computer it now runs on (ADR-0443): its active
// schedules and its memories. The app reads one computer and writes the other with existing
// requests. Nothing is deleted, and no connection or credential is read.
import equal from "fast-deep-equal/es6";
import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";

export interface BotMoveMemory {
  id: string;
  title: string;
  text: string;
  enabled: boolean;
  deleted: boolean;
  origin: { dotId: string };
}

export interface BotMovePlan {
  /** Active schedules to run on the new computer instead. */
  schedules: ScheduleSummary[];
  /** Schedules that can't be copied safely and keep running where they are. */
  staying: number;
  memories: BotMoveMemory[];
}

export interface BotMovePorts {
  pause(scheduleId: string): Promise<void>;
  resume(scheduleId: string): Promise<void>;
  /** Creates the schedule on the new computer for the Bot's chat there. */
  create(schedule: ScheduleSummary): Promise<ScheduleSummary>;
  setCadence(scheduleId: string, cadence: ScheduleSummary["cadence"]): Promise<void>;
  saveMemory(memory: BotMoveMemory): Promise<void>;
}

export interface BotMoveResult {
  schedules: number;
  memories: number;
  failed: number;
}

/**
 * A run count, a chain, a usage reset or a responsibility belongs to the old computer. An interval
 * schedule can't be created from the app.
 */
function copyable(schedule: ScheduleSummary): boolean {
  return (
    !schedule.id.startsWith(RESPONSIBILITY_ID_PREFIX) &&
    !schedule.maxRuns &&
    !schedule.contextFrom &&
    schedule.cadence.type !== "atReset" &&
    schedule.cadence.type !== "every"
  );
}

const targetsAgent = (schedule: ScheduleSummary, agents: ReadonlySet<string>) =>
  schedule.target.type === "agent" && agents.has(schedule.target.agentId);

/** The Bot's own run schedule, which every new chat of the Bot gets under this name. */
const isRunSchedule = (schedule: ScheduleSummary) => schedule.name?.startsWith("Bots: ") === true;

/** The schedule already on the new computer that stands for this one. */
function counterpart(
  schedule: ScheduleSummary,
  there: readonly ScheduleSummary[],
): ScheduleSummary | undefined {
  const samePrompt = there.filter((row) => row.prompt === schedule.prompt);
  return (
    samePrompt.find((row) => equal(row.cadence, schedule.cadence)) ??
    (isRunSchedule(schedule) ? samePrompt.find(isRunSchedule) : undefined)
  );
}

export function planBotMove(input: {
  dotId: string;
  sourceAgents: ReadonlySet<string>;
  sourceSchedules: readonly ScheduleSummary[];
  sourceMemories: readonly BotMoveMemory[];
  targetMemories: readonly BotMoveMemory[];
  redact(text: string): string;
}): BotMovePlan {
  const active = input.sourceSchedules.filter(
    (row) => row.status === "active" && targetsAgent(row, input.sourceAgents),
  );
  const memories = input.sourceMemories
    .filter((row) => !row.deleted && row.origin.dotId === input.dotId)
    .map((row) =>
      Object.assign({}, row, { title: input.redact(row.title), text: input.redact(row.text) }),
    )
    // A memory removed on the new computer keeps its id there, so it is not brought back.
    .filter(
      (row) =>
        !input.targetMemories.some(
          (other) =>
            other.id === row.id ||
            (!other.deleted && other.title === row.title && other.text === row.text),
        ),
    );
  const schedules = active.filter(copyable);
  return { schedules, staying: active.length - schedules.length, memories };
}

/**
 * Pauses on the old computer before anything is created on the new one, so a schedule never runs
 * on both. A schedule that can't be set up there is resumed where it was.
 */
export async function runBotMove(
  plan: BotMovePlan,
  targetSchedules: readonly ScheduleSummary[],
  ports: BotMovePorts,
): Promise<BotMoveResult> {
  const there = [...targetSchedules];
  const result: BotMoveResult = { schedules: 0, memories: 0, failed: 0 };
  for (const schedule of plan.schedules) {
    const existing = counterpart(schedule, there);
    // Paused on the new computer is the person's own choice: leave the old one running.
    if (existing && existing.status !== "active") {
      result.failed += 1;
      continue;
    }
    try {
      await ports.pause(schedule.id);
    } catch {
      result.failed += 1;
      continue;
    }
    try {
      if (!existing) there.push(await ports.create(schedule));
      else if (!equal(existing.cadence, schedule.cadence))
        await ports.setCadence(existing.id, schedule.cadence);
      result.schedules += 1;
    } catch {
      result.failed += 1;
      // If this fails too the schedule stays paused, which the person sees in its list.
      await ports.resume(schedule.id).catch(() => undefined);
    }
  }
  for (const memory of plan.memories) {
    try {
      await ports.saveMemory(memory);
      result.memories += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
