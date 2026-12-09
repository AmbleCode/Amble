// What the Bot panel lists above the long settings form: the eight things a Bot has, in the order
// `DESIGN.md` §2 gives them, each pointing at the part of the form (or the current layout) that
// sets it. A thing is listed only when there is something to set for this Bot.
import type { SpecialistSettingsGroup } from "../dot-home";
import { taskListChat } from "../bot-dock/data";
import type { Dot, DotChat } from "../model";

export type BotThing =
  | "conversations"
  | "routines"
  | "memory"
  | "skills"
  | "apps"
  | "computer"
  | "approvals"
  | "activity";

/** The eight things, in their fixed order. */
export const BOT_THINGS: readonly BotThing[] = [
  "conversations",
  "routines",
  "memory",
  "skills",
  "apps",
  "computer",
  "approvals",
  "activity",
];

/** The things that open their own place beside the chat: Memory, Skills, Apps and Activity. */
export type UpkeepThing = "memory" | "skills" | "plugins" | "bot-activity";

/**
 * Where a thing is set: a group of the long form below, the routines place (every routine the Bot
 * starts by itself, in one list), the Memory or Skills place, or the current layout for now.
 */
export type BotThingTarget =
  | { kind: "group"; group: SpecialistSettingsGroup }
  | { kind: "routines" }
  | { kind: "upkeep"; place: UpkeepThing }
  | { kind: "current" };

export interface BotThingRow {
  thing: BotThing;
  target: BotThingTarget;
  /** Conversations: the Bot's chats that are not archived. */
  chats?: number;
  /** Memory and Apps: whether the Bot's own switch for it is on. */
  on?: boolean;
}

/**
 * The rows for `dot`. Conversations, Routines and Activity need a chat sent on a computer (that is
 * where its chat list, schedules and check-ins are read); Memory needs the Bot to remember or
 * learn; Skills needs it to learn, since a Bot's skills change when it proposes one and the person
 * decides. Apps and Approvals are
 * the Bot's capability switches and its computer's rules; Computer is always settable.
 */
export function botPanelRows(input: { dot: Dot; chats: readonly DotChat[] }): BotThingRow[] {
  const { dot } = input;
  const sent = taskListChat(input.chats, dot.id, null) !== null;
  const chats = input.chats.filter((chat) => chat.dotId === dot.id && !chat.archivedAt).length;
  const remembers = dot.policy?.memory === true || dot.policy?.learning === true;
  const rows: Record<BotThing, BotThingRow | null> = {
    conversations: sent
      ? { thing: "conversations", target: { kind: "group", group: "conversations" }, chats }
      : null,
    routines: sent ? { thing: "routines", target: { kind: "routines" } } : null,
    memory: remembers
      ? { thing: "memory", target: { kind: "upkeep", place: "memory" }, on: true }
      : null,
    skills:
      dot.policy?.learning === true
        ? { thing: "skills", target: { kind: "upkeep", place: "skills" } }
        : null,
    apps: {
      thing: "apps",
      target: { kind: "upkeep", place: "plugins" },
      on: dot.policy?.connectedApps === true,
    },
    computer: { thing: "computer", target: { kind: "group", group: "computer" } },
    approvals: { thing: "approvals", target: { kind: "group", group: "computer" } },
    activity: sent
      ? { thing: "activity", target: { kind: "upkeep", place: "bot-activity" } }
      : null,
  };
  return BOT_THINGS.flatMap((thing) => {
    const row = rows[thing];
    return row ? [row] : [];
  });
}
