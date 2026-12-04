// A Bot's routines are the host's schedules that run in one of its chats. Schedules carry no Bot,
// so they are joined to Bots through the agents the Bots document binds to their chats.
//
// Changes use the same host schedule requests and the same guards as Amble's own schedule
// controls: the chat is registered with the host's Bots runtime before a routine is made, resumed
// or run; a run waits for the last one to end; and a change whose outcome is unknown blocks the
// next one until the routine's runs have been read again.
import type { ScheduleSummary, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { prepareBotsSchedule } from "../../amble-workflows/schedule-enrollment";
import {
  validateBotsConversationTarget,
  type BotsConversationTarget,
} from "../../amble-workflows/target";
import type {
  CreateRoutineRequest,
  ListRoutineRunsParams,
  ListRoutinesParams,
  Routine,
  RoutinePage,
  RoutineResponse,
  RoutineRun,
  RoutineRunAccepted,
  RoutineRunPage,
  RoutineSwitch,
  UpdateRoutineRequest,
} from "../../upstream/base/mobile/src/api/generated/model";
import { uncertainSchedules } from "../../utility-pages/schedule-uncertainty";
import { ApiError, fromHostError, notAvailable, outcomeUnknown } from "../errors";
import {
  askHost,
  currentSeamHost,
  hostChanged,
  requireHost,
  sendToHost,
  type SeamClient,
  type SeamHost,
} from "../host";
import {
  botByAgent,
  chatAgentOnHost,
  chatsOf,
  page,
  readBotsDocument,
  type BotsDocument,
  type SongChat,
} from "./shared";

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
  // Reading the runs is the review an uncertain change waits for; only a change that was already
  // unknown when this read began is cleared by it.
  const key = scheduleKey(routineId);
  const reviewing = uncertainSchedules.token(key);
  const inspected = await askHost((client) => client.scheduleInspect({ id: routineId }));
  if (!inspected.schedule) {
    throw new ApiError(inspected.error ?? "This routine is not there.", 404, ROUTINE_NOT_FOUND);
  }
  uncertainSchedules.clear(key, reviewing);
  const runs = [...inspected.schedule.runs]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(runOf);
  const { items, nextCursor } = page(runs, params);
  return { runs: items, nextCursor };
}

const OUTCOME_UNKNOWN = "SONG_SCHEDULE_OUTCOME_UNKNOWN";

/** The key Amble's schedule controls use for a schedule on the bound computer. */
function scheduleKey(routineId: string, host: SeamHost = requireHost()): string {
  return `${host.serverId}:${routineId}`;
}

/**
 * Registers a Bot's chat with the host's Bots runtime before a routine is made, resumed or run,
 * after checking the chat's agent is still the one saved, exactly as Amble's schedule form does.
 */
async function enrollChat(chat: SongChat, host: SeamHost): Promise<void> {
  const agentId = chatAgentOnHost(chat, host);
  if (!chat.workspaceId) {
    throw new ApiError("This chat has not started yet.", 404, "CONVERSATION_NOT_STARTED");
  }
  const target: BotsConversationTarget = {
    serverId: host.serverId,
    workspaceId: chat.workspaceId,
    agentId,
    draftId: chat.draftId,
    dotId: chat.dotId,
  };
  const current = () => currentSeamHost() === host;
  try {
    const validated = await validateBotsConversationTarget(target, {
      getClient: (serverId) => (serverId === host.serverId && current() ? host.client : null),
      isConnected: current,
      isCurrent: current,
    });
    await prepareBotsSchedule(target, { validate: async () => validated });
  } catch (error) {
    throw fromHostError(error);
  }
}

/** A Bot's routine as the host holds it now, with the chat it runs in. */
async function routineTarget(
  routineId: string,
  host: SeamHost,
): Promise<{ schedule: StoredSchedule; chat: SongChat; document: BotsDocument }> {
  const [{ document }, inspected] = await Promise.all([
    readBotsDocument(host),
    askHost((client) => client.scheduleInspect({ id: routineId }), host),
  ]);
  const schedule = inspected.schedule;
  const agentId = schedule?.target.type === "agent" ? schedule.target.agentId : null;
  const chat = agentId ? document.chats.find((row) => row.agentId === agentId) : undefined;
  if (!schedule || !chat) throw new ApiError("This routine is not there.", 404, ROUTINE_NOT_FOUND);
  return { schedule, chat, document };
}

/**
 * Sends one change to a routine that exists, on the host the operation pinned; if another host is
 * bound by then, nothing is sent. As in Amble's schedule controls, any failure once it was sent
 * leaves the outcome unknown and blocks the next change until the runs are read again.
 */
async function changeRoutine<Result extends { error: string | null }>(
  routineId: string,
  send: (client: SeamClient) => Promise<Result>,
  host: SeamHost,
): Promise<Result> {
  if (currentSeamHost() !== host) throw hostChanged();
  const key = scheduleKey(routineId, host);
  let result: Result;
  try {
    result = await send(host.client);
  } catch {
    uncertainSchedules.add(key);
    throw outcomeUnknown(OUTCOME_UNKNOWN);
  }
  if (result.error || currentSeamHost() !== host) {
    uncertainSchedules.add(key);
    throw outcomeUnknown(OUTCOME_UNKNOWN);
  }
  return result;
}

function refuseWhileUncertain(routineId: string, host: SeamHost): void {
  if (uncertainSchedules.has(scheduleKey(routineId, host))) throw outcomeUnknown(OUTCOME_UNKNOWN);
}

/** A routine in one of a Bot's chats, run on a cron schedule. */
export async function createRoutine(
  _organizationId: string,
  request: CreateRoutineRequest,
): Promise<RoutineResponse> {
  if (request.goalId) throw notAvailable("Linking a routine to a goal");
  const host = requireHost();
  const { document } = await readBotsDocument(host);
  const chat = chatsOf(document, request.botId).find(
    (row) => row.draftId === request.conversationId || row.agentId === request.conversationId,
  );
  if (!chat) {
    throw new ApiError("This conversation is not there.", 404, "CONVERSATION_NOT_FOUND");
  }
  const agentId = chatAgentOnHost(chat, host);
  await enrollChat(chat, host);
  const created = await sendToHost(
    OUTCOME_UNKNOWN,
    (client) =>
      client.scheduleCreate({
        name: request.title?.trim() || null,
        prompt: request.instruction,
        cadence: {
          type: "cron",
          expression: request.cron,
          ...(request.timezone ? { timezone: request.timezone } : {}),
        },
        target: { type: "agent", agentId },
      }),
    host,
  );
  if (!created.schedule) {
    throw new ApiError(created.error ?? "The routine was not made.", 400, "SONG_SCHEDULE_REFUSED");
  }
  return { routine: routineOf(created.schedule, request.botId, document) };
}

/** Changes a routine's title, instruction or schedule. */
export async function updateRoutine(
  _organizationId: string,
  routineId: string,
  request: UpdateRoutineRequest,
): Promise<RoutineResponse> {
  const host = requireHost();
  refuseWhileUncertain(routineId, host);
  const { schedule, chat, document } = await routineTarget(routineId, host);
  let cadence: { type: "cron"; expression: string; timezone?: string } | undefined;
  if (request.cron !== undefined || request.timezone !== undefined) {
    const expression =
      request.cron ?? (schedule.cadence.type === "cron" ? schedule.cadence.expression : undefined);
    if (!expression) {
      throw new ApiError("Give this routine a schedule.", 400, "ROUTINE_SCHEDULE_REQUIRED");
    }
    const timezone =
      request.timezone ??
      (schedule.cadence.type === "cron" ? schedule.cadence.timezone : undefined);
    cadence = { type: "cron", expression, ...(timezone ? { timezone } : {}) };
  }
  const result = await changeRoutine(
    routineId,
    (client) =>
      client.scheduleUpdate({
        id: routineId,
        ...(request.title !== undefined ? { name: request.title.trim() || null } : {}),
        ...(request.instruction !== undefined ? { prompt: request.instruction } : {}),
        ...(cadence ? { cadence } : {}),
      }),
    host,
  );
  if (!result.schedule) return getRoutine("", routineId);
  return { routine: routineOf(result.schedule, chat.dotId, document) };
}

export async function pauseRoutine(
  _organizationId: string,
  routineId: string,
): Promise<RoutineSwitch> {
  const host = requireHost();
  refuseWhileUncertain(routineId, host);
  await routineTarget(routineId, host);
  await changeRoutine(routineId, (client) => client.schedulePause({ id: routineId }), host);
  return { enabled: false };
}

export async function resumeRoutine(
  _organizationId: string,
  routineId: string,
): Promise<RoutineSwitch> {
  const host = requireHost();
  refuseWhileUncertain(routineId, host);
  const { chat } = await routineTarget(routineId, host);
  await enrollChat(chat, host);
  await changeRoutine(routineId, (client) => client.scheduleResume({ id: routineId }), host);
  return { enabled: true };
}

/** Runs a routine now, once its last run has ended. The shared screen asks the person first. */
export async function runRoutine(
  _organizationId: string,
  routineId: string,
): Promise<RoutineRunAccepted> {
  const host = requireHost();
  refuseWhileUncertain(routineId, host);
  const { schedule, chat } = await routineTarget(routineId, host);
  if (schedule.runs.some((run) => run.status === "running" && !run.endedAt)) {
    throw new ApiError("This routine is still running.", 409, "SONG_SCHEDULE_STILL_RUNNING");
  }
  await enrollChat(chat, host);
  const result = await changeRoutine(
    routineId,
    (client) => client.scheduleRunOnce({ id: routineId }),
    host,
  );
  const newest = [...(result.schedule?.runs ?? [])].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  )[0];
  return { accepted: true, runId: newest?.id ?? "" };
}

/** Deletes a routine; its chat and earlier work stay. The shared screen asks the person first. */
export async function deleteRoutine(_organizationId: string, routineId: string): Promise<void> {
  const host = requireHost();
  refuseWhileUncertain(routineId, host);
  await routineTarget(routineId, host);
  await changeRoutine(routineId, (client) => client.scheduleDelete({ id: routineId }), host);
}
