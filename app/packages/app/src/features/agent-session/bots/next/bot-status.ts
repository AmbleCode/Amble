// A Bot's one status line and its dot (`DESIGN.md` §5), from the shared status-line rule over
// Amble's own facts: what waits on the person from the host's Needs you, and which of the Bot's
// chats have a turn running in an agent the app has loaded.
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import type { ChannelSummary } from "../upstream/base/app/src/lib/channels/queries";
import { statusLine } from "../upstream/base/app/src/skins/column/model";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import type { Dot, DotChat, DotsData } from "../model";

export interface BotWaiting {
  approvals: number;
  questions: number;
}

export interface BotStatus {
  line: string;
  /** The dot's state, drawn with `getStatusDotColor`; null draws no dot. */
  bucket: SidebarStateBucket | null;
}

/**
 * The computer this Bot runs on is known to be unreachable, as a workspace's would be. Other Bots
 * are unaffected. A computer still connecting is not reported.
 */
export function botIsOffline(
  data: Pick<DotsData, "chats" | "runsOn">,
  dot: Dot,
  statuses: ReadonlyMap<string, string>,
): boolean {
  const serverId =
    resolveDotComputerServerId(dot, data.chats, data.runsOn) ?? dot.profileBinding?.serverId;
  const status = serverId ? statuses.get(serverId) : undefined;
  return status === "offline" || status === "error";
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
 * What the Bot is doing, in one line: waiting on the person outranks working, which outranks
 * being ready. Per-Bot pause is not offered by hosts yet, so a Bot never reads as paused here.
 */
export function botStatusOf(input: {
  botId: string;
  name: string;
  waiting: BotWaiting | undefined;
  chats: readonly DotChat[];
  running: (chat: DotChat) => boolean;
  /** The Bot's own computer cannot be reached. */
  offline?: boolean;
}): BotStatus {
  const { botId, name, waiting, chats, running } = input;
  // Nothing loaded from an unreachable computer can be current, so none of it is claimed.
  if (input.offline) return { line: "Offline", bucket: null };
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
  return { line, bucket: channels.some((channel) => channel.busy) ? "running" : null };
}
