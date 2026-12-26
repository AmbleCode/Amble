// Writing the brief: the schedule on the open chat, and moving the Chief of Staff role to it.
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { prepareBotsSchedule } from "../amble-workflows/schedule-enrollment";
import { botsConversationTarget, validateBotsConversationTarget } from "../amble-workflows/target";
import type { Dot, DotChat } from "../model";
import {
  briefCron,
  CHIEF_LOOK_NAME,
  CHIEF_LOOK_PROMPT,
  MORNING_BRIEF_NAME,
  MORNING_BRIEF_PROMPT,
  onAgent,
} from "./model";

type Client = NonNullable<ReturnType<ReturnType<typeof getHostRuntimeStore>["getClient"]>>;
type Cadence = Parameters<Client["scheduleCreate"]>[0]["cadence"];

export interface BriefChange {
  client: Client;
  agentId: string;
  chat: DotChat;
  dot: Dot;
  /** This chat's brief, or null when it has none. */
  saved: ScheduleSummary | null;
  /** The switch position the person asked for, or the current one for a new time. */
  next: boolean;
  /** The time to run at, and whether the person typed it. */
  at: string;
  typed: boolean;
  /** Briefs on other chats that this one takes over. */
  held: readonly ScheduleSummary[];
  /** This Bot's own conversations: the Chief of Staff never leaves itself out. */
  ownAgentIds: readonly string[];
  /** Looks on any chat: they stop with the brief and move with the role. */
  looks: readonly ScheduleSummary[];
}

function done<T extends { error: string | null }>(result: T): T {
  if (result.error) throw new Error(result.error);
  return result;
}

async function enroll(chat: DotChat, dot: Dot) {
  const target = botsConversationTarget(chat, dot);
  if (!target) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
  const runtime = getHostRuntimeStore();
  const validated = await validateBotsConversationTarget(target, {
    getClient: (id) => runtime.getClient(id),
    isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
    isCurrent: () => true,
  });
  await prepareBotsSchedule(target, { validate: async () => validated });
}

/** A new brief takes the prompt, time and choices of the one it takes over. */
async function create(change: BriefChange, cadence: Cadence) {
  const { client, held, typed } = change;
  const from = held[0];
  const created = done(
    await client.scheduleCreate({
      name: MORNING_BRIEF_NAME,
      prompt: from?.prompt ?? MORNING_BRIEF_PROMPT,
      taskMode: "ask",
      cadence: !typed && from ? (from.cadence as Cadence) : cadence,
      target: { type: "agent", agentId: change.agentId },
    }),
  );
  if (!created.schedule) throw new Error("schedule/create");
  const leftOut = (from?.briefLeftOut ?? []).filter((id) => !change.ownAgentIds.includes(id));
  if (!leftOut.length && !from?.briefOutsideText) return;
  done(
    await client.scheduleUpdate({
      id: created.schedule.id,
      briefOutsideText: from?.briefOutsideText === true,
      briefLeftOut: leftOut,
    }),
  );
}

async function adjust(input: BriefChange, saved: ScheduleSummary, cadence: Cadence) {
  const { client, next } = input;
  // A time typed over a cadence edited elsewhere replaces it; the switch alone keeps it.
  if (input.typed) done(await client.scheduleUpdate({ id: saved.id, cadence }));
  if (next === (saved.status === "active")) return;
  done(
    next
      ? await client.scheduleResume({ id: saved.id })
      : await client.schedulePause({ id: saved.id }),
  );
}

export async function saveBrief(input: BriefChange): Promise<void> {
  const cadence: Cadence = {
    type: "cron",
    expression: briefCron(input.at),
    timezone: getDeviceTimeZone(),
  };
  if (input.next) await enroll(input.chat, input.dot);
  if (input.saved) await adjust(input, input.saved, cadence);
  else if (input.next) await create(input, cadence);
  for (const other of input.held) done(await input.client.scheduleDelete({ id: other.id }));
  await carryLooks(input);
}

async function carryLooks(input: BriefChange) {
  const { client, agentId, looks, next } = input;
  const own = looks.find((look) => onAgent(look, agentId));
  if (!next) {
    if (own?.status === "active") done(await client.schedulePause({ id: own.id }));
    return;
  }
  const others = input.held.length ? looks.filter((look) => !onAgent(look, agentId)) : [];
  const running = others.find((look) => look.status === "active");
  if (running) await saveLooks({ client, agentId, own, cadence: running.cadence as Cadence });
  for (const other of others) done(await client.scheduleDelete({ id: other.id }));
}

/** Turns the looks of this chat on at a cadence, or off when there is none. */
export async function saveLooks(input: {
  client: Client;
  agentId: string;
  own: ScheduleSummary | undefined;
  cadence: Cadence | null;
}): Promise<void> {
  const { client, agentId, own, cadence } = input;
  if (!cadence) {
    if (own?.status === "active") done(await client.schedulePause({ id: own.id }));
    return;
  }
  if (!own) {
    done(
      await client.scheduleCreate({
        name: CHIEF_LOOK_NAME,
        prompt: CHIEF_LOOK_PROMPT,
        taskMode: "ask",
        cadence,
        target: { type: "agent", agentId },
      }),
    );
    return;
  }
  done(await client.scheduleUpdate({ id: own.id, cadence }));
  if (own.status !== "active") done(await client.scheduleResume({ id: own.id }));
}
