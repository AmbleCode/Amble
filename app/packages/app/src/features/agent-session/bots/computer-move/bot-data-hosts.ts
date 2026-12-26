// The real computers behind a move: existing Bots, schedule and knowledge requests, each sent to
// the one computer it is about.
import type { ScheduleCadence, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { requestBotsKnowledge } from "../host-capabilities";
import { requestBotsPages, supportsBotsPages } from "../host-pages";
import { redactSecrets } from "../roster-menu/export-bot";
import type { BotMoveMemory, BotMovePorts, planBotMove } from "./bot-data";

export type BotMoveRead = Parameters<typeof planBotMove>[0] & {
  targetSchedules: ScheduleSummary[];
  ports: BotMovePorts;
};

export interface BotMoveSources {
  read(input: {
    dotId: string;
    from: string;
    to: string;
    /** The Bot's chat on the new computer. */
    agentId: string;
    /** The Bot's chats on the old computer that this device still lists. */
    fromAgents: string[];
  }): Promise<BotMoveRead>;
}

function client(serverId: string) {
  const found = getHostRuntimeStore().getClient(serverId);
  if (!found) throw new Error("HOST_UNAVAILABLE");
  return found;
}

/** `planBotMove` leaves interval schedules where they are, so none reach the new computer. */
const creatable = (cadence: ScheduleCadence) =>
  cadence as Exclude<ScheduleCadence, { type: "every" }>;

function check(payload: { error: string | null }) {
  if (payload.error) throw new Error(payload.error);
}

async function schedules(serverId: string): Promise<ScheduleSummary[]> {
  const payload = await client(serverId).scheduleList();
  check(payload);
  return payload.schedules;
}

/** Chats continued elsewhere leave the device's list, so the old computer is asked too. */
async function botAgents(serverId: string, dotId: string, listed: string[]) {
  const agents = new Set(listed);
  if (supportsBotsPages(serverId)) {
    const result = await requestBotsPages(serverId, { action: "list_bindings" });
    if (result.type === "bindings")
      for (const binding of result.bindings)
        if (binding.dotId === dotId) agents.add(binding.agentId);
  }
  return agents;
}

async function knowledge(serverId: string, agentId: string) {
  const result = await requestBotsKnowledge(serverId, { action: "snapshot", agentId });
  if (result.type !== "snapshot") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
  return result.snapshot;
}

/** Memory belongs to the Bot, so any one of its chats on that computer can read it. */
async function memoriesOf(serverId: string, agents: Iterable<string>): Promise<BotMoveMemory[]> {
  let failure: unknown = null;
  for (const agentId of agents) {
    try {
      return (await knowledge(serverId, agentId)).memories;
    } catch (error) {
      failure = error;
    }
  }
  if (failure) throw failure;
  return [];
}

export const botMoveSources: BotMoveSources = {
  async read({ dotId, from, to, agentId, fromAgents }) {
    const sourceAgents = await botAgents(from, dotId, fromAgents);
    const sourceSchedules = await schedules(from);
    const sourceMemories = await memoriesOf(from, sourceAgents);
    const targetSchedules = (await schedules(to)).filter(
      (row) => row.target.type === "agent" && row.target.agentId === agentId,
    );
    const target = sourceMemories.length ? await knowledge(to, agentId) : null;
    return {
      dotId,
      sourceAgents,
      sourceSchedules,
      sourceMemories,
      targetMemories: target?.memories ?? [],
      redact: redactSecrets,
      targetSchedules,
      ports: {
        pause: async (id) => check(await client(from).schedulePause({ id })),
        resume: async (id) => check(await client(from).scheduleResume({ id })),
        setCadence: async (id, cadence) =>
          check(await client(to).scheduleUpdate({ id, cadence: creatable(cadence) })),
        create: async (schedule) => {
          const payload = await client(to).scheduleCreate({
            prompt: schedule.prompt,
            ...(schedule.name ? { name: schedule.name } : {}),
            ...(schedule.taskMode !== undefined ? { taskMode: schedule.taskMode } : {}),
            ...(schedule.expiresAt ? { expiresAt: schedule.expiresAt } : {}),
            cadence: creatable(schedule.cadence),
            target: { type: "agent", agentId },
            runOnCreate: false,
          });
          check(payload);
          if (!payload.schedule) throw new Error("SCHEDULE_NOT_CREATED");
          return payload.schedule;
        },
        saveMemory: async (memory) => {
          const saved = await requestBotsKnowledge(to, {
            action: "save_memory",
            agentId,
            generation: target?.generation ?? 0,
            memoryId: memory.id,
            expectedRevision: 0,
            title: memory.title,
            text: memory.text,
            enabled: memory.enabled,
          });
          if (saved.type !== "memory") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
        },
      },
    };
  },
};
