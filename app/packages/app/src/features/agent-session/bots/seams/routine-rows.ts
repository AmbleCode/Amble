// One list of everything a Bot starts by itself. Amble keeps four owners for it: schedules (which
// include check-ins, saved as schedules with a name prefix), responsibilities, and tracked pages.
// Each stays the only place its own changes are made; this module only puts what they read into the
// shape the shared routine screens draw, in the order the shared rule gives, and leaves private or
// secret-looking text masked as the check-in and schedule screens already do.
import { maskForDisplay } from "../check-ins/model";
import { ApiError } from "./errors";
import { mergeRoutines } from "../upstream/base/app/src/lib/routines/merged";
import type { CheckIn, Goal } from "../upstream/base/app/src/lib/api/generated/model";
import type { Routine } from "../upstream/base/mobile/src/api/generated/model";

/** A row's owner, from its id. Schedules keep their own ids; the other two are marked. */
export type RoutineOwner = "schedule" | "responsibility" | "tracked-page";

export const RESPONSIBILITY_PREFIX = "responsibility:";
export const TRACKED_PAGE_PREFIX = "tracked-page:";

export function routineOwnerOf(id: string): RoutineOwner {
  if (id.startsWith(RESPONSIBILITY_PREFIX)) return "responsibility";
  if (id.startsWith(TRACKED_PAGE_PREFIX)) return "tracked-page";
  return "schedule";
}

/** The code for a change asked of a row that is changed in its own place. */
export const ROUTINE_CHANGED_ELSEWHERE = "ROUTINE_CHANGED_ELSEWHERE";

/**
 * A responsibility or a tracked page is listed with the Bot's routines but changed where it keeps
 * its own controls (a responsibility's durable request journal and confirmations, a tracked page's
 * panel), so nothing is sent for it from a shared screen.
 */
export function refuseOtherOwners(routineId: string): void {
  const owner = routineOwnerOf(routineId);
  if (owner === "schedule") return;
  throw new ApiError(
    owner === "responsibility"
      ? "Change this responsibility under Responsibilities and tracked pages. It keeps its own controls."
      : "Change this tracked page under Responsibilities and tracked pages. It keeps its own controls.",
    409,
    ROUTINE_CHANGED_ELSEWHERE,
  );
}

/** Text from a schedule, a goal or a page, as a row shows it: credential-shaped words are hidden. */
export function mask(text: string): string {
  return maskForDisplay(text);
}

export interface RoutineRowSources {
  /** Every schedule row of the Bots' chats, in the host's order (check-ins included). */
  schedules: readonly Routine[];
  /** The ids among `schedules` that are check-ins. */
  checkInIds: ReadonlySet<string>;
  /** Responsibility rows, already marked; `scheduleIds` are the wake schedules each one owns. */
  responsibilities: readonly { row: Routine; scheduleId: string | null }[];
  /** Tracked-page rows, already marked. */
  trackedPages: readonly Routine[];
}

function goalOf(row: Routine): Goal {
  return {
    id: row.id,
    botId: row.botId,
    conversationId: row.conversation.id,
    threadId: "",
    title: row.title ?? "",
    instruction: row.instruction,
    successCriteria: "",
    status: row.enabled ? "active" : "paused",
    progress: "",
    lastResult: null,
    subscriptions: [],
    recurring: false,
    endsWhenMet: false,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
    completedAt: null,
  };
}

function checkInOf(row: Routine): CheckIn {
  return {
    id: row.id,
    botId: row.botId,
    conversationId: row.conversation.id,
    focus: "",
    subject: row.title ?? "",
    sourceLink: null,
    enabled: row.enabled,
    intervalMinutes: 0,
    nextRunAt: row.nextRunAt,
    lastRunAt: row.lastRun?.at ?? null,
    lastStatus: row.lastRun?.status ?? "",
    lastError: null,
    lastRun: null,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  };
}

/**
 * The rows in the shared order (working first; then routines, responsibilities and check-ins; then
 * tracked pages, working first). A schedule that wakes a responsibility is not a row of its own: it
 * is one of that responsibility's starts, as the shared rule says of a goal's schedules.
 */
export function mergeRoutineRows(sources: RoutineRowSources): Routine[] {
  const wakes = new Map<string, string>();
  for (const { row, scheduleId } of sources.responsibilities) {
    if (scheduleId) wakes.set(scheduleId, row.id);
  }
  const byId = new Map<string, Routine>();
  for (const row of sources.schedules) byId.set(row.id, row);
  for (const { row } of sources.responsibilities) byId.set(row.id, row);
  const starts: Routine[] = [];
  for (const row of sources.schedules) {
    if (sources.checkInIds.has(row.id)) continue;
    starts.push({ ...row, goalId: wakes.get(row.id) ?? null });
  }
  const merged = mergeRoutines({
    routines: starts,
    goals: sources.responsibilities.map(({ row }) => goalOf(row)),
    checkIns: sources.schedules.filter((row) => sources.checkInIds.has(row.id)).map(checkInOf),
  });
  const rows = merged.flatMap((entry) => {
    const row = byId.get(entry.id);
    return row ? [row] : [];
  });
  const pages = [...sources.trackedPages].sort((a, b) => Number(b.enabled) - Number(a.enabled));
  return [...rows, ...pages];
}
