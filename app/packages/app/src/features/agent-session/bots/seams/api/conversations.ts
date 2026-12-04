// Conversations, read from the chat links in the host's Bots document (links only, never their
// contents) and what the app knows about each chat's agent.
import type {
  Conversation,
  ConversationPage,
  ConversationResponse,
  ConversationSummary,
  ListConversationsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError } from "../errors";
import { currentSeamHost, type SeamAgent } from "../host";
import { principal } from "../principal";
import { page, readBotsDocument, type SongChat } from "./shared";

function summaryOf(chat: SongChat, agent: SeamAgent | undefined): ConversationSummary {
  const createdAt = new Date(chat.createdAt).toISOString();
  return {
    id: chat.draftId,
    name: chat.title || agent?.title || "",
    botIds: [chat.dotId],
    threadId: chat.agentId ?? chat.draftId,
    active: true,
    lastMessageAt: agent ? new Date(agent.updatedAt).toISOString() : null,
    summary: null,
    opening: null,
    lastMessage: agent?.lastMessage ?? null,
    lastMessageBotId: agent?.lastMessage ? chat.dotId : null,
    createdAt,
    pinned: false,
    lastReadAt: null,
    canRename: principal().canWrite,
    task: false,
    work: [],
    busy: agent?.running ?? false,
  };
}

function agentsById(): Map<string, SeamAgent> {
  return new Map((currentSeamHost()?.agents?.() ?? []).map((agent) => [agent.id, agent]));
}

/** The newest conversations first, every Bot's or one Bot's; `q` matches their names. */
export async function listConversations(
  _organizationId: string,
  params?: ListConversationsParams,
): Promise<ConversationPage> {
  const { document } = await readBotsDocument();
  const agents = agentsById();
  const query = params?.q?.trim().toLowerCase();
  const rows = document.chats
    .filter((chat) => !params?.botId || chat.dotId === params.botId)
    .map((chat) => summaryOf(chat, chat.agentId ? agents.get(chat.agentId) : undefined))
    .filter((row) => !query || row.name.toLowerCase().includes(query))
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  const { items, nextCursor } = page(rows, params);
  return { conversations: items, nextCursor };
}

export async function getConversation(
  _organizationId: string,
  conversationId: string,
): Promise<ConversationResponse> {
  const { document } = await readBotsDocument();
  const chat = document.chats.find((row) => row.draftId === conversationId);
  if (!chat) {
    throw new ApiError("This conversation is not there.", 404, "CONVERSATION_NOT_FOUND");
  }
  const summary = summaryOf(chat, chat.agentId ? agentsById().get(chat.agentId) : undefined);
  const conversation: Conversation = {
    id: summary.id,
    name: summary.name,
    botIds: summary.botIds,
    threadId: summary.threadId,
    active: summary.active,
    lastMessageAt: summary.lastMessageAt,
    work: summary.work,
  };
  return { conversation };
}
