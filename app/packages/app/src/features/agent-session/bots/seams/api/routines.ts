// A Bot's routines are the host's schedules that run in one of its chats. Schedules carry no Bot,
// so they are joined to Bots through the agents the Bots document binds to their chats.
import type { ScheduleSummary, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type {
  ListRoutineRunsParams,
  ListRoutinesParams,
  Routine,
  RoutinePage,
  RoutineResponse,
  RoutineRun,
  RoutineRunPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError } from "../errors";
import { askHost } from "../host";
import { botByAgent, page, readBotsDocument, type BotsDocument } from "./shared";

/** The cadence in words, as a routine's row says when it runs. */
export function cadenceSentence(cadence: ScheduleSummary["cadence"]): string {
  if (cadence.type === "cron") return cadence.expression;
  if (cadence.type === "at") return `Once at ${cadence.at}`;
  const minutes = Math.round(cadence.everyMs / 60_000);
  return minutes % 60 === 0 ? `Every ${minutes / 60} hour(s)` : `Every ${minutes} minute(s)`;
}

function routineOf(schedule: ScheduleSummary, botId: string, document: BotsDocument): Routine {
  const agentId = schedule.target.type === "agent" ? schedule.target.agentId : null;
  const chat = document.chats.find((row) => row.agentId === agentId);
  return {
    id: schedule.id,
    botId,
    schedule: cadenceSentence(schedule.cadence),
    cron: schedule.cadence.type === "cron" ? schedule.cadence.expression : "",
    timezone: schedule.cadence.type === "cron" ? (schedule.cadence.timezone ?? "") : "",
    instruction: schedule.prompt,
    title: schedule.name,
    conversation: {
      id: chat?.draftId ?? agentId ?? "",
      name: chat?.title ?? null,
      title: chat?.title ?? null,
      gone: !chat,
    },
    enabled: schedule.status === "active",
    nextRunAt: schedule.nextRunAt ?? "",
    lastRun: schedule.lastRunAt ? { status: null, at: schedule.lastRunAt } : null,
    goalId: null,
    createdAt: schedule.createdAt,
  };
}

async function botRoutines(): Promise<Routine[]> {
  const [{ document }, listed] = await Promise.all([
    readBotsDocument(),
    askHost((client) => client.scheduleList()),
  ]);
  if (listed.error) throw new ApiError(listed.error, 400, "SCHEDULE_LIST_FAILED");
  const bots = botByAgent(document);
  return listed.schedules.flatMap((schedule) => {
    const botId = schedule.target.type === "agent" ? bots.get(schedule.target.agentId) : undefined;
    return botId ? [routineOf(schedule, botId, document)] : [];
  });
}

export async function listRoutines(
  _organizationId: string,
  params?: ListRoutinesParams,
): Promise<RoutinePage> {
  const all = await botRoutines();
  const rows = params?.botId ? all.filter((routine) => routine.botId === params.botId) : all;
  const { items, nextCursor } = page(rows, params);
  return { routines: items, nextCursor };
}

const ROUTINE_NOT_FOUND = "ROUTINE_NOT_FOUND";

export async function getRoutine(
  _organizationId: string,
  routineId: string,
): Promise<RoutineResponse> {
  const routine = (await botRoutines()).find((row) => row.id === routineId);
  if (!routine) throw new ApiError("This routine is not there.", 404, ROUTINE_NOT_FOUND);
  return { routine };
}

function runOf(run: StoredSchedule["runs"][number]): RoutineRun {
  return {
    id: run.id,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.endedAt,
    error: run.error,
    source: "schedule",
  };
}

/** A routine's runs, newest first. */
export async function listRoutineRuns(
  _organizationId: string,
  routineId: string,
  params?: ListRoutineRunsParams,
): Promise<RoutineRunPage> {
  const inspected = await askHost((client) => client.scheduleInspect({ id: routineId }));
  if (!inspected.schedule) {
    throw new ApiError(inspected.error ?? "This routine is not there.", 404, ROUTINE_NOT_FOUND);
  }
  const runs = [...inspected.schedule.runs]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(runOf);
  const { items, nextCursor } = page(runs, params);
  return { runs: items, nextCursor };
}
