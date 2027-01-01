// Bot reset, following OpenBot's Reset (CopilotKit/OpenBot, MIT; `resetBot` in its api/openapi).
// OpenBot deletes what a Bot holds for one person and keeps the Bot. Amble moves it aside: a record
// is written first, the notes are moved beside it, and conversations are archived, never deleted.
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { BotDocument, BotResetCounts } from "@getpaseo/protocol/bots";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { BotsResetPort } from "../bot-sync/service.js";

export interface BotResetAgent {
  id: string;
  labels: Record<string, string>;
  archivedAt?: string | null;
}

export interface BotResetNotes {
  noteCount(): Promise<number>;
  moveNotesAside(destination: string): Promise<void>;
  forgetChats(agentIds: readonly string[]): Promise<void>;
}

export interface BotResetPorts {
  serverId: string;
  /** Where each reset keeps what it moved aside. */
  directory: string;
  now?(): Date;
  /** Records why a reset failed on this computer. */
  warn?(error: unknown, botId: string): void;
  listAgents(): Promise<readonly BotResetAgent[]>;
  /** Stops the run, if any, and archives the conversation. It stays in History. */
  archiveAgent(agentId: string): Promise<void>;
  listSchedules(): Promise<readonly StoredSchedule[]>;
  deleteSchedules(agentId: string): Promise<unknown>;
  goals: {
    open(agentIds: ReadonlySet<string>): Promise<readonly unknown[]>;
    complete(agentIds: ReadonlySet<string>): Promise<number>;
  };
  /** The "allow for this conversation" and "always allow" answers the owner gave this Bot. */
  standing: {
    list(botId: string, agentIds: readonly string[]): Promise<readonly { id: string }[]>;
    revoke(botId: string, agentIds: readonly string[]): Promise<void>;
  };
  notes(botId: string): BotResetNotes;
  memorySources: {
    list(botId: string): Promise<readonly unknown[]>;
    remove(botId: string): Promise<void>;
  };
}

/**
 * The conversations a reset takes: those this computer's document links to the Bot and those
 * labelled as its own. A conversation that any other Bot links or labels is never taken.
 */
function select(
  botId: string,
  document: BotDocument,
  serverId: string,
  agents: readonly BotResetAgent[],
) {
  const owner = new Map(
    agents.map((agent) => [agent.id, readBotAgentDescriptor(agent.labels)?.dotId ?? null]),
  );
  const others = new Set(
    document.chats.flatMap((chat) => (chat.dotId !== botId && chat.agentId ? [chat.agentId] : [])),
  );
  const takeable = (agentId: string) => {
    const labelled = owner.get(agentId);
    return !others.has(agentId) && (!labelled || labelled === botId);
  };
  const linked = document.chats.filter((chat) => chat.dotId === botId && chat.agentId);
  const here = linked.filter((chat) => chat.serverId === null || chat.serverId === serverId);
  const agentIds = new Set<string>();
  for (const chat of here) if (takeable(chat.agentId!)) agentIds.add(chat.agentId!);
  for (const agent of agents)
    if (owner.get(agent.id) === botId && takeable(agent.id)) agentIds.add(agent.id);
  const linkedHere = new Set(here.map((chat) => chat.agentId!));
  const live = agents.filter((agent) => agentIds.has(agent.id) && !agent.archivedAt);
  return {
    chats: here,
    agentIds,
    live,
    conversations: here.length + live.filter((agent) => !linkedHere.has(agent.id)).length,
    conversationsKept: linked.length - here.length,
  };
}

export function createBotReset(ports: BotResetPorts): BotsResetPort {
  async function read(botId: string, document: BotDocument) {
    const selected = select(botId, document, ports.serverId, await ports.listAgents());
    const ids = [...selected.agentIds];
    const schedules = (await ports.listSchedules()).filter(
      (schedule) =>
        schedule.target.type === "agent" && selected.agentIds.has(schedule.target.agentId),
    );
    const goals = await ports.goals.open(selected.agentIds);
    const standing = await ports.standing.list(botId, ids);
    const memorySources = await ports.memorySources.list(botId);
    const counts: BotResetCounts = {
      conversations: selected.conversations,
      memories: memorySources.length,
      memoriesFormed: await ports.notes(botId).noteCount(),
      schedules: schedules.length,
      goals: goals.length,
      standingApprovals: standing.length,
      conversationsKept: selected.conversationsKept,
    };
    return { selected, ids, schedules, goals, standing, memorySources, counts };
  }

  return {
    failed(botId, error) {
      ports.warn?.(error, botId);
    },
    async plan(botId, document) {
      return (await read(botId, document)).counts;
    },
    async apply(botId, document, assertCurrent) {
      const found = await read(botId, document);
      assertCurrent();
      const stamp = (ports.now?.() ?? new Date()).toISOString().replace(/[:.]/g, "-");
      const bot = createHash("sha256").update(botId).digest("hex").slice(0, 16);
      const savedTo = path.join(ports.directory, `${stamp}-${bot}-${randomUUID().slice(0, 8)}`);
      await fs.mkdir(savedTo, { recursive: true, mode: 0o700 });
      // The record comes first: nothing is changed unless it is on disk.
      await fs.writeFile(
        path.join(savedTo, "reset.json"),
        JSON.stringify(
          {
            version: 1,
            botId,
            chats: found.selected.chats,
            conversationIds: found.ids,
            schedules: found.schedules,
            goals: found.goals,
            standingApprovals: found.standing,
            memorySources: found.memorySources,
          },
          null,
          2,
        ),
        { mode: 0o600, flag: "wx" },
      );
      assertCurrent();
      // Goals before schedules: finishing a goal is what stops its own wake.
      await ports.goals.complete(found.selected.agentIds);
      for (const agentId of found.ids) await ports.deleteSchedules(agentId);
      await ports.standing.revoke(botId, found.ids);
      assertCurrent();
      for (const agent of found.selected.live) await ports.archiveAgent(agent.id);
      const notes = ports.notes(botId);
      await notes.forgetChats(found.ids);
      await notes.moveNotesAside(path.join(savedTo, "notes"));
      await ports.memorySources.remove(botId);
      return {
        counts: found.counts,
        savedTo,
        removedChats: found.selected.chats.map((chat) => chat.draftId),
      };
    },
  };
}
