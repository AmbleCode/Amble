import { boardEntries } from "@/features/agent-session/bots/board-list-model";
import type { Dot, DotChat, DotsData } from "@/features/agent-session/bots/model";
import {
  orbPaletteIndex,
  parseBallChoice,
  readBotLook,
} from "@/features/agent-session/bots/pets/look/bot-look";
import { customIdOfChoice } from "@/features/agent-session/bots/pets/custom-pets";
import { petSlugOfChoice } from "@/features/agent-session/bots/pets/petdex";
import type { WatchBotLook, WatchBotState } from "./contract";
import type { WatchPetPicture } from "./bot-pictures";
import type { WatchTarget } from "./controller";

/** One Bot as the phone knows it, before the controller gives it this session's ids. */
export interface WatchBotSource {
  botId: string;
  name: string;
  look: WatchBotLook;
  state: WatchBotState;
  /** Chats with this Bot that wait on the person. */
  waiting: number;
  computer: string;
  /** The chat a message goes to: the newest one on a connected computer. */
  chat?: { serverId: string; agentId: string };
}

export interface WatchBotsInput {
  /** The device's saved Bots list, or null before it has been read. */
  data: DotsData | null;
  roster: { pinned: readonly string[]; hidden: readonly string[] };
  /** Only agents this phone may show and act on. */
  targets: readonly WatchTarget[];
  hosts: readonly { serverId: string; label: string }[];
  online(serverId: string): boolean;
  /** Requests computers hold for a Bot, by Bot id. They count as waiting on the person. */
  held?: ReadonlyMap<string, number>;
  /** The still picture of a saved pet choice, once it is ready. */
  picture?(choice: string): WatchPetPicture | null;
  /** The saved Bots look for a computer, exactly as saved. */
  rawLook(serverId: string | null): string | null;
}

function isPet(choice: string | undefined): boolean {
  return petSlugOfChoice(choice) !== null || customIdOfChoice(choice) !== null;
}

/** The ball the phone draws for a Bot: its custom stops, else its seeded palette. */
function ballLook(botId: string, choice: string | undefined): WatchBotLook {
  const custom = parseBallChoice(choice);
  if (custom) return { kind: "orb", color: orbPaletteIndex(botId), colors: [...custom] };
  const legacy = choice && !isPet(choice) ? choice : botId;
  return { kind: "orb", color: orbPaletteIndex(legacy) };
}

function lookFor(dot: Dot, raw: string | null, picture: WatchBotsInput["picture"]): WatchBotLook {
  const choice = dot.mascot;
  const custom = parseBallChoice(choice);
  if (custom) return ballLook(dot.id, choice);
  if (readBotLook(raw).id === "orb") return ballLook(dot.id, undefined);
  if (!isPet(choice)) return ballLook(dot.id, choice);
  const still = picture?.(choice!);
  if (!still) return ballLook(dot.id, choice);
  const { rev, credit } = still;
  return {
    kind: "pet",
    rev,
    color: orbPaletteIndex(dot.id),
    ...(credit ? { credit } : {}),
  };
}

function stateOf(rows: readonly WatchTarget[], newest: WatchTarget): WatchBotState {
  if (rows.some((row) => row.status === "needsInput")) return "needsYou";
  if (newest.status === "error") return "attention";
  if (rows.some((row) => row.status === "ready")) return "ready";
  if (rows.some((row) => row.status === "working")) return "working";
  return "idle";
}

/**
 * The Bots the phone lists, waiting ones first, then in the phone's own order. Undefined until the
 * saved list has been read, so the watch is never told there are no Bots when nobody looked yet.
 */
export function readWatchBots(input: WatchBotsInput): WatchBotSource[] | undefined {
  const { data } = input;
  if (!data) return undefined;
  const targets = new Map(
    input.targets.map((row) => [JSON.stringify([row.serverId, row.agentId]), row]),
  );
  const labels = new Map(input.hosts.map((host) => [host.serverId, host.label]));
  const chats = new Map<string, DotChat[]>();
  for (const chat of data.chats) {
    if (chat.archivedAt || !chat.agentId || !chat.serverId) continue;
    const list = chats.get(chat.dotId);
    if (list) list.push(chat);
    else chats.set(chat.dotId, [chat]);
  }
  const entries = boardEntries(data, {
    pinned: new Set(input.roster.pinned),
    hidden: new Set(input.roster.hidden),
  });
  const bots = entries.flatMap((entry): WatchBotSource[] => {
    if (entry.kind !== "bot") return [];
    const { dot } = entry;
    const own = (chats.get(dot.id) ?? []).sort((a, b) => b.createdAt - a.createdAt);
    const live = own.flatMap((chat) => {
      const row = targets.get(JSON.stringify([chat.serverId, chat.agentId]));
      return row ? [row] : [];
    });
    const newest = live[0];
    const lastServer = own[0]?.serverId ?? null;
    let state: WatchBotState = "noChat";
    if (newest) state = stateOf(live, newest);
    else if (lastServer && !input.online(lastServer)) state = "offline";
    const serverId = newest?.serverId ?? lastServer;
    const held = input.held?.get(dot.id) ?? 0;
    if (held > 0) state = "needsYou";
    return [
      {
        botId: dot.id,
        name: dot.name,
        look: lookFor(dot, input.rawLook(serverId), input.picture),
        state,
        waiting: live.filter((row) => row.status === "needsInput").length + held,
        computer: newest?.computer ?? (lastServer ? (labels.get(lastServer) ?? "") : ""),
        ...(newest ? { chat: { serverId: newest.serverId, agentId: newest.agentId } } : {}),
      },
    ];
  });
  const needsFirst = (bot: WatchBotSource) => (bot.state === "needsYou" ? 0 : 1);
  return bots.sort((a, b) => needsFirst(a) - needsFirst(b));
}

/** The Bot whose chat a call's target is, if it's a Bot's chat. */
export function watchCallBot(
  chats: readonly { dotId: string; serverId?: string | null; agentId?: string | null }[],
  targetKey: string,
): string | undefined {
  return chats.find((chat) => JSON.stringify([chat.serverId, chat.agentId]) === targetKey)?.dotId;
}
