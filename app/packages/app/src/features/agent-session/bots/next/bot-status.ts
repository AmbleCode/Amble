// A Bot's one status line and its dot (`DESIGN.md` §5), from the shared status-line rule over
// Amble's own facts: what waits on the person from the host's Needs you, which of the Bot's chats
// have a turn running in an agent the app has loaded, and which hold a finished or failed run the
// person has not seen yet (the host's unread mark on that chat's agent).
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import type { BotsT } from "../kit/strings";
import type { ChannelSummary } from "../upstream/base/app/src/lib/channels/queries";
import { statusLine } from "../upstream/base/app/src/skins/column/model";
import type { DotChat } from "../model";

export interface BotWaiting {
  approvals: number;
  questions: number;
}

/** The host's unread mark on one chat's agent. */
export interface RunFlags {
  requiresAttention?: boolean;
  attentionReason?: "finished" | "error" | "permission" | null;
  attentionTimestamp?: Date | null;
  archivedAt?: Date | null;
}

/** A run that ended in one of the Bot's chats and that nobody has seen yet. */
export interface BotRun {
  outcome: "finished" | "failed";
  chat: DotChat;
  /** When it ended, or 0 when the host did not say. */
  at: number;
}

export interface BotStatus {
  line: string;
  /** The dot's state, drawn with `getStatusDotColor`; null draws no dot. */
  bucket: SidebarStateBucket | null;
}

function runOf(chat: DotChat, flags: RunFlags | undefined): BotRun | null {
  if (!flags?.requiresAttention || flags.archivedAt) return null;
  const at = flags.attentionTimestamp?.getTime() ?? 0;
  if (flags.attentionReason === "error") return { outcome: "failed", chat, at };
  if (flags.attentionReason === "finished") return { outcome: "finished", chat, at };
  return null;
}

/** A failure is looked at before a finish; among the same outcome, the latest first. */
function comesFirst(run: BotRun, other: BotRun): boolean {
  if (run.outcome !== other.outcome) return run.outcome === "failed";
  return run.at > other.at;
}

/**
 * The unseen run a Bot's row reports, and opening the Bot goes to. The host's mark is the only
 * source: a host that sends none reports none, and reading the chat clears it on every device.
 */
export function unseenRunOf(
  botId: string,
  chats: readonly DotChat[],
  flagsOf: (chat: DotChat) => RunFlags | undefined,
): BotRun | null {
  let first: BotRun | null = null;
  for (const chat of chats) {
    if (chat.dotId !== botId || chat.archivedAt) continue;
    const run = runOf(chat, flagsOf(chat));
    if (run && (!first || comesFirst(run, first))) first = run;
  }
  return first;
}

function runLine(run: BotRun, t: BotsT): string {
  const chat = run.chat.title.trim();
  if (run.outcome === "failed") return chat ? t("Failed · {{chat}}", { chat }) : t("Failed");
  return chat ? t("Finished · {{chat}}", { chat }) : t("Finished");
}

/** The Bot's chats as conversations with it, busy where an agent is running a turn. */
function channelsOf(
  botId: string,
  chats: readonly DotChat[],
  running: (chat: DotChat) => boolean,
): ChannelSummary[] {
  return chats
    .filter((chat) => chat.dotId === botId && !chat.archivedAt)
    .map((chat) => {
      const at = new Date(chat.createdAt).toISOString();
      return {
        id: chat.draftId,
        name: chat.title,
        agentIds: [botId],
        threadId: chat.draftId,
        active: true,
        lastMessageAt: null,
        summary: chat.title || null,
        lastMessage: null,
        lastMessageAgentId: null,
        createdAt: at,
        pinned: false,
        lastReadAt: null,
        busy: running(chat),
      };
    });
}

/**
 * What the Bot is doing, in one line, in the app's order of urgency: waiting on the person, then
 * an unseen failure, then working, then an unseen finish, then ready. Per-Bot pause is not offered
 * by hosts yet, so a Bot never reads as paused here.
 */
export function botStatusOf(input: {
  botId: string;
  name: string;
  waiting: BotWaiting | undefined;
  chats: readonly DotChat[];
  running: (chat: DotChat) => boolean;
  unseen?: BotRun | null;
  t: BotsT;
}): BotStatus {
  const { botId, name, waiting, chats, running, unseen, t } = input;
  const channels = channelsOf(botId, chats, running);
  const attention = waiting
    ? {
        botId,
        name,
        approvals: waiting.approvals,
        questions: waiting.questions,
        handoffs: 0,
        unread: 0,
        paused: false,
        notify: "all" as const,
        items: 0,
        tasks: { needsInput: 0, ready: 0, failed: 0 },
        waitingIn: null,
      }
    : undefined;
  const line = statusLine({ attention, channels, agentId: botId });
  if (waiting && (waiting.approvals > 0 || waiting.questions > 0)) {
    return { line, bucket: "needs_input" };
  }
  if (unseen?.outcome === "failed") return { line: runLine(unseen, t), bucket: "failed" };
  if (channels.some((channel) => channel.busy)) return { line, bucket: "running" };
  if (unseen) return { line: runLine(unseen, t), bucket: "attention" };
  return { line, bucket: null };
}
