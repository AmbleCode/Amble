// A Bot's routines are the host's schedules that run in one of its chats. Schedules carry no Bot,
// so they are joined to Bots through the agents the Bots document binds to their chats. The list
// also shows the Bot's responsibilities and tracked pages, read from their own owners and shown
// as rows that can be read but not changed here: each of those keeps its own controls (a
// responsibility's durable request journal and confirmations, a tracked page's panel), so a
// change to one is refused with where to make it.
//
// Changes use the same host schedule requests and the same guards as Amble's own schedule
// controls: the chat is registered with the host's Bots runtime before a routine is made, resumed
// or run; a run waits for the last one to end; and a change whose outcome is unknown blocks the
// next one until the routine's runs have been read again.
import { formatDateTime } from "@/utils/schedule-format";
import type { ScheduleSummary, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { BotResponsibility } from "@getpaseo/protocol/bot-responsibilities";
import type { BotTracking } from "@getpaseo/protocol/bot-tracking";
import { isCheckInSchedule } from "../../check-ins/model";
import { prepareBotsSchedule } from "../../amble-workflows/schedule-enrollment";
import {
  validateBotsConversationTarget,
  type BotsConversationTarget,
} from "../../amble-workflows/target";
import type { ScheduleRunPushOutcome } from "@getpaseo/protocol/schedule/types";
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
  mask,
  mergeRoutineRows,
  refuseOtherOwners,
  RESPONSIBILITY_PREFIX,
  routineOwnerOf,
  TRACKED_PAGE_PREFIX,
} from "../routine-rows";
import {
  botByAgent,
  chatAgentOnHost,
  chatsOf,
  iso,
  page,
  readBotsDocument,
  type BotsDocument,
  type BotChat,
} from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

/** The cadence in words, as a routine's row says when it runs. */
export function cadenceSentence(cadence: ScheduleSummary["cadence"]): string {
  if (cadence.type === "cron") return cadence.expression;
  if (cadence.type === "at") return `Once at ${formatDateTime(cadence.at)}`;
  if (cadence.type === "atReset") return "When usage resets";
  const minutes = Math.round(cadence.everyMs / 60_000);
  return minutes % 60 === 0 ? `Every ${minutes / 60} hour(s)` : `Every ${minutes} minute(s)`;
}

/** Whether the host says it understands where a scheduled run happens (this computer or Cloud). */
function advertises(host: SeamHost, feature: string): boolean {
  const features = host.client.getLastServerInfoMessage()?.features as
    | Record<string, unknown>
    | undefined;
  return features?.[feature] === true;
}

function conversationOf(chat: BotChat | undefined, agentId: string | null) {
  keepAsWritten(chat?.title);
  return {
    id: chat?.draftId ?? agentId ?? "",
    name: chat?.title ?? null,
    title: chat?.title ?? null,
    gone: !chat,
  };
}

function routineOf(
  schedule: ScheduleSummary,
  botId: string,
  document: BotsDocument,
  runsOnCloud = false,
): Routine {
  const agentId = schedule.target.type === "agent" ? schedule.target.agentId : null;
  const chat = document.chats.find((row) => row.agentId === agentId);
  const when = cadenceSentence(schedule.cadence);
  keepAsWritten(mask(schedule.prompt), schedule.name ? mask(schedule.name) : null);
  return {
    id: schedule.id,
    botId,
    // Where it runs is said only when the host offers the choice and this one runs on Cloud.
    schedule: runsOnCloud && schedule.runOn?.type === "cloud" ? `${when} on Amble Cloud` : when,
    cron: schedule.cadence.type === "cron" ? schedule.cadence.expression : "",
    timezone: schedule.cadence.type === "cron" ? (schedule.cadence.timezone ?? "") : "",
    instruction: mask(schedule.prompt),
    title: schedule.name ? mask(schedule.name) : null,
    conversation: conversationOf(chat, agentId),
    enabled: schedule.status === "active",
    nextRunAt: schedule.nextRunAt ?? "",
    lastRun: schedule.lastRunAt ? { status: null, at: schedule.lastRunAt } : null,
    goalId: null,
    createdAt: schedule.createdAt,
  };
}

/** The chats on this host that have started, one per agent: where responsibilities and pages live. */
function startedChats(document: BotsDocument, host: SeamHost): BotChat[] {
  const seen = new Set<string>();
  return document.chats.filter((chat) => {
    if (chat.serverId !== host.serverId || !chat.workspaceId || !chat.agentId) return false;
    if (seen.has(chat.agentId)) return false;
    seen.add(chat.agentId);
    return true;
  });
}

function responsibilityRow(
  chat: BotChat,
  id: string,
  record: BotResponsibility | null,
  active: boolean,
): Routine {
  const agentId = chat.agentId ?? null;
  if (record) keepAsWritten(mask(record.objective), mask(record.name));
  return {
    id: `${RESPONSIBILITY_PREFIX}${id}`,
    botId: chat.dotId,
    schedule: record ? "When it is due" : "Private to its conversation",
    cron: "",
    timezone: "",
    instruction: record
      ? mask(record.objective)
      : "Its details are private to the conversation that made it.",
    title: record ? mask(record.name) : "A responsibility",
    conversation: conversationOf(chat, agentId),
    enabled: active,
    nextRunAt: record?.nextWakeAt ?? "",
    lastRun: null,
    goalId: null,
    createdAt: record ? record.updatedAt : "",
  };
}

/** The readable record in an owner's answer to a snapshot of one record. */
function recordOf(
  answer: { type: string; records?: BotResponsibility[]; record?: BotResponsibility | null },
  id: string,
): BotResponsibility | undefined {
  if (answer.type === "snapshot") return answer.records?.find((entry) => entry.id === id);
  return answer.type === "responsibility" ? (answer.record ?? undefined) : undefined;
}

/**
 * What Bots' responsibilities say, read the way the responsibilities panel opens: the owner's
 * minimal control list, then each record that is readable on its own. Nothing here creates, wakes
 * or recovers anything. A chat whose owner cannot be read is left out, never guessed.
 */
async function readResponsibilities(
  host: SeamHost,
  document: BotsDocument,
): Promise<{ row: Routine; scheduleId: string | null }[]> {
  if (!advertises(host, "botResponsibilities")) return [];
  const read = async (chat: BotChat) => {
    const target = {
      dotId: chat.dotId,
      serverId: host.serverId,
      workspaceId: chat.workspaceId ?? "",
      agentId: chat.agentId ?? "",
    };
    try {
      const controls = await askHost(
        (client) => client.botResponsibilities({ action: "control_snapshot", target }),
        host,
      );
      if (controls.type !== "controls") return [];
      return await Promise.all(
        controls.controls.map(async (control) => {
          const active = control.desiredState === "active";
          if (control.code) {
            return { row: responsibilityRow(chat, control.id, null, active), scheduleId: null };
          }
          try {
            const answer = await askHost(
              (client) =>
                client.botResponsibilities({ action: "snapshot", target, recordId: control.id }),
              host,
            );
            const record = recordOf(answer, control.id);
            return {
              row: responsibilityRow(chat, control.id, record ?? null, active),
              scheduleId: record?.scheduleId ?? null,
            };
          } catch {
            return { row: responsibilityRow(chat, control.id, null, active), scheduleId: null };
          }
        }),
      );
    } catch {
      return [];
    }
  };
  return (await Promise.all(startedChats(document, host).map(read))).flat();
}

function trackedPageRow(chat: BotChat, tracking: BotTracking): Routine {
  const minutes = tracking.intervalMinutes;
  keepAsWritten(mask(tracking.title || tracking.url));
  return {
    id: `${TRACKED_PAGE_PREFIX}${tracking.id}`,
    botId: chat.dotId,
    schedule: minutes % 60 === 0 ? `Every ${minutes / 60} hour(s)` : `Every ${minutes} minute(s)`,
    cron: "",
    timezone: "",
    instruction: mask(`Watches ${tracking.url}`),
    title: mask(tracking.title || tracking.url),
    conversation: conversationOf(chat, chat.agentId ?? null),
    enabled: tracking.status === "active",
    nextRunAt: iso(tracking.nextCheckAt) ?? "",
    lastRun: null,
    goalId: null,
    createdAt: iso(tracking.createdAt) ?? "",
  };
}

/** Pages a Bot's agent watches, read with the panel's own list request. */
async function readTrackedPages(host: SeamHost, document: BotsDocument): Promise<Routine[]> {
  if (!advertises(host, "botTracking")) return [];
  const read = async (chat: BotChat) => {
    const agentId = chat.agentId ?? "";
    try {
      const answer = await askHost(
        (client) => client.botTracking({ action: "list", botId: agentId }),
        host,
      );
      if (answer.type !== "list") return [];
      return answer.trackings
        .filter((entry) => entry.botId === agentId)
        .map((entry) => trackedPageRow(chat, entry));
    } catch {
      return [];
    }
  };
  return (await Promise.all(startedChats(document, host).map(read))).flat();
}

async function botRoutines(): Promise<Routine[]> {
  const host = requireHost();
  const [{ document }, listed] = await Promise.all([
    readBotsDocument(host),
    askHost((client) => client.scheduleList(), host),
  ]);
  if (listed.error) throw new ApiError(listed.error, 400, "SCHEDULE_LIST_FAILED");
  const bots = botByAgent(document);
  const runOnShown = advertises(host, "botRunTarget");
  const own = listed.schedules.flatMap((schedule) => {
    const botId = schedule.target.type === "agent" ? bots.get(schedule.target.agentId) : undefined;
    return botId ? [{ schedule, row: routineOf(schedule, botId, document, runOnShown) }] : [];
  });
  const [responsibilities, trackedPages] = await Promise.all([
    readResponsibilities(host, document),
    readTrackedPages(host, document),
  ]);
  return mergeRoutineRows({
    schedules: own.map((entry) => entry.row),
    checkInIds: new Set(
      own.filter((entry) => isCheckInSchedule(entry.schedule)).map((entry) => entry.row.id),
    ),
    responsibilities,
    trackedPages,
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

/** A run as Run history draws it, with what became of its notification where the host kept that. */
export type BotRoutineRun = RoutineRun & { pushOutcome?: ScheduleRunPushOutcome };

function runOf(run: StoredSchedule["runs"][number]): BotRoutineRun {
  return {
    id: run.id,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.endedAt,
    error: run.error ? mask(run.error) : run.error,
    source: "schedule",
    ...(run.chatNotice ? { chatNotice: run.chatNotice } : {}),
    pushOutcome: run.pushOutcome,
  };
}

/** Writes a run's chat notice again. The host never runs the work again for this. */
export async function resendRoutineNotice(
  _organizationId: string,
  routineId: string,
  runId: string,
): Promise<void> {
  const result = await sendToHost(OUTCOME_UNKNOWN, (client) =>
    client.scheduleResendNotice({ id: routineId, runId }),
  );
  if (result.run?.chatNotice !== "sent") {
    throw new ApiError(
      result.error ? mask(result.error) : "The notice did not reach the chat.",
      409,
      "ROUTINE_NOTICE_NOT_SENT",
    );
  }
}

/** A routine's runs, newest first. */
export async function listRoutineRuns(
  _organizationId: string,
  routineId: string,
  params?: ListRoutineRunsParams,
): Promise<RoutineRunPage> {
  // A responsibility or a tracked page has no schedule runs here: its own panel shows its history.
  if (routineOwnerOf(routineId) !== "schedule") return { runs: [], nextCursor: null };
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

const OUTCOME_UNKNOWN = "BOT_SCHEDULE_OUTCOME_UNKNOWN";

/** The key Amble's schedule controls use for a schedule on the bound computer. */
function scheduleKey(routineId: string, host: SeamHost = requireHost()): string {
  return `${host.serverId}:${routineId}`;
}

/**
 * Registers a Bot's chat with the host's Bots runtime before a routine is made, resumed or run,
 * after checking the chat's agent is still the one saved, exactly as Amble's schedule form does.
 */
async function enrollChat(chat: BotChat, host: SeamHost): Promise<void> {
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
): Promise<{ schedule: StoredSchedule; chat: BotChat; document: BotsDocument }> {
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
    // The host's own words are shown, so a refusal (its limits on how often, how many, how soon)
    // reads as the host wrote it. The change still counts as uncertain until its runs are read.
    throw result.error ? uncertainWith(result.error) : outcomeUnknown(OUTCOME_UNKNOWN);
  }
  return result;
}

function uncertainWith(reason: string): ApiError {
  return new ApiError(
    `The computer answered: ${mask(reason)}. Check this routine's runs before trying again.`,
    409,
    OUTCOME_UNKNOWN,
  );
}

function refuseWhileUncertain(routineId: string, host: SeamHost): void {
  refuseOtherOwners(routineId);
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
    throw new ApiError(created.error ?? "The routine was not made.", 400, "BOT_SCHEDULE_REFUSED");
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
    throw new ApiError("This routine is still running.", 409, "BOT_SCHEDULE_STILL_RUNNING");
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
