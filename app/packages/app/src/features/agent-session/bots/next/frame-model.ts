// The new Bots layout's rules: its widths, its compact tabs, and what happens when a shared screen
// asks to go somewhere. Kept apart from the frame so each is a plain function.
import type { SharedLocation, SharedView } from "../kit/compat/expo-router/locations";
import { roomProjectOf } from "../seams/room-id";

/** The three widths the frame lays out for (`DESIGN.md` §2). */
export type FrameWidth = "wide" | "medium" | "compact";

/** At least this wide, the right pane sits beside the chat. */
export const WIDE_MIN_WIDTH = 1020;
/** Below this width the selector would leave the chat too narrow; use the compact layout instead. */
export const SELECTOR_MIN_WIDTH = 700;
/** The right pane's width beside the chat. */
export const RIGHT_PANE_WIDTH = 360;

export function frameWidth(width: number, compact: boolean): FrameWidth {
  if (compact || width < SELECTOR_MIN_WIDTH) return "compact";
  return width >= WIDE_MIN_WIDTH ? "wide" : "medium";
}

/** A compact tab: what it is called and the shared screen at its root. */
export interface FrameTab {
  /** The route group the shared tab layout names, e.g. `(bots)`. */
  name: string;
  label: string;
  view: SharedView;
}

/** Bots and Chats. Needs you is no tab: Bots shows what waits, and its Review row opens the screen. */
export const FRAME_TABS: readonly FrameTab[] = [
  { name: "(bots)", label: "Bots", view: "bots" },
  { name: "(conversations)", label: "Chats", view: "conversations" },
];

/** What the frame does when a shared screen goes somewhere. */
export type FrameRoute =
  | { kind: "stay" }
  | { kind: "tab"; view: SharedView }
  | { kind: "open-bot"; botId: string; fresh?: boolean }
  | { kind: "bot-panel"; botId: string }
  | { kind: "new-bot" }
  /** The routines list, one routine, or the form that makes or changes one: shown in place. */
  | { kind: "routines" }
  /** What a Bot remembers, the skills Bots offer, one skill, or the note where a skill changes. */
  | { kind: "upkeep" }
  /** A chat a shared screen opened: the Bot it belongs to and the chat's agent. */
  | { kind: "open-chat"; botId: string; channelId: string }
  /** A chat of the Chats list, named by its own id (a Bot's chat link): the frame finds its Bot. */
  | { kind: "open-conversation"; channelId: string }
  /** A project's team chat: the room, with its Coordinator. */
  | { kind: "open-room"; projectId: string }
  /** The Chats list's "New chat": which Bot to talk to, shown in place. */
  | { kind: "new-chat" }
  | { kind: "needs-you"; requestId: string | null }
  | { kind: "not-here"; view: SharedView };

/** The shared screens that make up the routines place. */
export const ROUTINE_VIEWS = new Set<SharedView>(["routines", "routine", "routine-form"]);

/** The shared screens that make up the Memory and Skills places. */
export const UPKEEP_VIEWS = new Set<SharedView>([
  "memory",
  "skills",
  "skill",
  "skill-form",
  "connections",
  "plugins",
  "bot-activity",
  "vault",
]);

/** Whether Memory, Skills, a skill or the skill form is the top of the shared stack. */
export function upkeepIsOpen(stack: readonly SharedLocation[]): boolean {
  const top = stack.at(-1);
  return top !== undefined && UPKEEP_VIEWS.has(top.view);
}

/** Whether New Bot is the top of the shared stack: it stays there and the frame draws its place. */
export function newBotIsOpen(stack: readonly SharedLocation[]): boolean {
  return stack.at(-1)?.view === "new-bot";
}

/** Whether the routines list, a routine or its form is the top of the shared stack. */
export function routinesAreOpen(stack: readonly SharedLocation[]): boolean {
  const top = stack.at(-1);
  return top !== undefined && ROUTINE_VIEWS.has(top.view);
}

/** Whether New chat is the top of the shared stack: it stays there and the frame draws its place. */
export function newChatIsOpen(stack: readonly SharedLocation[]): boolean {
  return stack.at(-1)?.view === "new-conversation";
}

const TAB_VIEWS = new Set<SharedView>(FRAME_TABS.map((tab) => tab.view));
/**
 * The other names Needs you goes by: a notification opens `approvals`, an older link `needs-you`,
 * and the tab it used to be keeps working as `notifications`.
 */
const NEEDS_YOU_VIEWS = new Set<SharedView>(["approvals", "needs-you", "notifications"]);

/** A chat a shared screen asked for: a team chat's room, a Bot's chat, or a chat by its own id. */
function conversationRoute(params: SharedLocation["params"]): FrameRoute | null {
  const { channelId, agentId } = params;
  const roomId = roomProjectOf(channelId ?? "");
  if (roomId) return { kind: "open-room", projectId: roomId };
  if (!channelId) return null;
  return agentId
    ? { kind: "open-chat", botId: agentId, channelId }
    : { kind: "open-conversation", channelId };
}

/**
 * The place a shared screen asked for, read from the top of the shared stack. A tab root switches
 * tabs; a Bot's page opens that Bot beside its chat; a Bot's setup opens that Bot with its Bot
 * panel (Amble's long settings form); New Bot stays on the stack and is drawn as its own place; the routines list, a routine
 * and its form stay on the stack and are drawn as the routines place; Memory, Skills and one skill
 * stay on the stack and are drawn as the upkeep place; Needs you
 * (under any of its names) opens at the request it was asked for; anything the layout does not
 * show yet says so instead of drawing a dead screen.
 */
export function frameRoute(stack: readonly SharedLocation[]): FrameRoute {
  const top = stack.at(-1);
  if (!top) return { kind: "stay" };
  if (TAB_VIEWS.has(top.view)) {
    return stack.length > 1 ? { kind: "tab", view: top.view } : { kind: "stay" };
  }
  if (NEEDS_YOU_VIEWS.has(top.view)) {
    return { kind: "needs-you", requestId: top.params.requestId ?? null };
  }
  if (top.view === "bot" && top.params.botId) {
    // New chat's choice of one Bot asks for an empty chat, not the Bot's newest.
    return top.params.fresh === "1"
      ? { kind: "open-bot", botId: top.params.botId, fresh: true }
      : { kind: "open-bot", botId: top.params.botId };
  }
  if (top.view === "bot-setup" && top.params.botId)
    return { kind: "bot-panel", botId: top.params.botId };
  const chat = top.view === "conversation" ? conversationRoute(top.params) : null;
  if (chat) return chat;
  if (top.view === "new-conversation") return { kind: "new-chat" };
  if (top.view === "new-bot") return { kind: "new-bot" };
  if (ROUTINE_VIEWS.has(top.view)) return { kind: "routines" };
  if (UPKEEP_VIEWS.has(top.view)) return { kind: "upkeep" };
  return { kind: "not-here", view: top.view };
}
