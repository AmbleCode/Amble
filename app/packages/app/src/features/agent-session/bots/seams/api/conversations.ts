// Conversations, read from the chat links in the host's Bots document (links only, never their
// contents) and what the app knows about each chat's agent. A message goes to the chat's agent on
// its own computer; starting a chat is done by Amble's own Bot composer.
import type {
  Conversation,
  ConversationPage,
  ConversationResponse,
  ConversationSummary,
  ListConversationsParams,
  SendConversationMessageRequest,
  SentConversationMessage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { dismissChatNotifications } from "@/features/navigation/notifications/delivered";
import { ApiError, declined, notAvailable } from "../errors";
import { currentSeamHost, requireHost, sendToHost, type SeamAgent, type SeamRoom } from "../host";
import { principal } from "../principal";
import { roomConversationId, roomProjectOf } from "../room-id";
import { chatAgentOnHost, page, readBotsDocument, type BotChat } from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

/** When the person last saw it: now, unless the app still marks what the agent did as unseen. */
/** An ISO time, or null when the time is missing or zero: a zero time is "no date", never 1970. */
export function isoOrNull(ms: number | Date | null | undefined): string | null {
  const value = ms instanceof Date ? ms.getTime() : ms;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? new Date(value).toISOString()
    : null;
}

function readAt(agent: SeamAgent | undefined): string | null {
  return agent && !agent.unread ? isoOrNull(agent.updatedAt) : null;
}

function summaryOf(chat: BotChat, agent: SeamAgent | undefined): ConversationSummary {
  const createdAt = isoOrNull(chat.createdAt) ?? "";
  keepAsWritten(chat.title, agent?.title, agent?.lastMessage);
  return {
    id: chat.draftId,
    name: chat.title || agent?.title || "",
    botIds: [chat.dotId],
    threadId: chat.agentId ?? chat.draftId,
    active: true,
    lastMessageAt: isoOrNull(agent?.updatedAt),
    summary: null,
    opening: null,
    lastMessage: agent?.lastMessage ?? null,
    lastMessageBotId: agent?.lastMessage ? chat.dotId : null,
    createdAt,
    pinned: false,
    lastReadAt: readAt(agent),
    canRename: principal().canWrite,
    task: false,
    work: [],
    busy: agent?.running ?? false,
  };
}

/** A project's team chat: the Coordinator routes and hands off, so it is one chat of the team. */
function roomSummary(room: SeamRoom, agent: SeamAgent | undefined): ConversationSummary {
  keepAsWritten(room.name, agent?.lastMessage);
  return {
    id: roomConversationId(room.id),
    name: room.name,
    botIds: [...room.botIds],
    threadId: room.agentId ?? roomConversationId(room.id),
    active: true,
    lastMessageAt: isoOrNull(agent?.updatedAt),
    summary: null,
    opening: null,
    lastMessage: agent?.lastMessage ?? null,
    lastMessageBotId: null,
    createdAt: isoOrNull(room.createdAt) ?? "",
    pinned: false,
    lastReadAt: readAt(agent),
    canRename: false,
    task: false,
    work: [],
    busy: agent?.running ?? false,
  };
}

function roomsOnDevice(): readonly SeamRoom[] {
  return currentSeamHost()?.rooms?.() ?? [];
}

function agentsById(): Map<string, SeamAgent> {
  return new Map((currentSeamHost()?.agents?.() ?? []).map((agent) => [agent.id, agent]));
}

/** Every listed conversation, or one Bot's: its chats and its team chats. */
async function conversationRows(botId?: string): Promise<ConversationSummary[]> {
  const { document } = await readBotsDocument();
  const agents = agentsById();
  const rooms = roomsOnDevice();
  // A project's Coordinator is reached through its team chat, so its own chats are not listed twice.
  const coordinators = new Set(rooms.map((room) => room.coordinatorId));
  const chatRows = document.chats
    .filter((chat) => !coordinators.has(chat.dotId))
    .filter((chat) => !botId || chat.dotId === botId)
    .map((chat) => summaryOf(chat, chat.agentId ? agents.get(chat.agentId) : undefined));
  const teamRows = rooms
    .filter((room) => !botId || room.botIds.includes(botId))
    .map((room) => roomSummary(room, room.agentId ? agents.get(room.agentId) : undefined));
  return [...chatRows, ...teamRows];
}

/** The newest conversations first, every Bot's or one Bot's; `q` matches their names. */
export async function listConversations(
  _organizationId: string,
  params?: ListConversationsParams,
): Promise<ConversationPage> {
  const query = params?.q?.trim().toLowerCase();
  const rows = (await conversationRows(params?.botId))
    .filter((row) => !query || row.name.toLowerCase().includes(query))
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
  const { items, nextCursor } = page(rows, params);
  return { conversations: items, nextCursor };
}

/**
 * The conversations where the words were said, each showing the line that matched. The computer's
 * History search answers: it reads the messages it has saved, so it can miss older ones, and a
 * computer without that search finds nothing here.
 */
export async function searchConversationContent(words: string): Promise<ConversationSummary[]> {
  const search = words.trim().slice(0, 256);
  const host = currentSeamHost();
  if (search.length < 2 || !host) return [];
  const [{ entries }, rows] = await Promise.all([
    host.client.fetchAgentHistory({ search, page: { limit: 200 } }),
    conversationRows(),
  ]);
  const said = new Map(entries.map((entry) => [entry.agent.id, entry.contentMatch?.snippet]));
  return rows.flatMap((row) => {
    const snippet = said.get(row.threadId);
    if (!snippet) return [];
    keepAsWritten(snippet);
    return [{ ...row, lastMessage: snippet }];
  });
}

export async function getConversation(
  _organizationId: string,
  conversationId: string,
): Promise<ConversationResponse> {
  const projectId = roomProjectOf(conversationId);
  if (projectId !== null) {
    const room = roomsOnDevice().find((row) => row.id === projectId);
    if (!room) throw new ApiError("This team chat is not there.", 404, "CONVERSATION_NOT_FOUND");
    const summary = roomSummary(room, agentsById().get(room.agentId ?? ""));
    return {
      conversation: {
        id: summary.id,
        name: summary.name,
        botIds: summary.botIds,
        threadId: summary.threadId,
        active: summary.active,
        lastMessageAt: summary.lastMessageAt,
        work: summary.work,
      },
    };
  }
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

/** Sends the person's message to a chat's agent, as the chat's own composer does. */
export async function sendConversationMessage(
  _organizationId: string,
  conversationId: string,
  request: SendConversationMessageRequest,
): Promise<SentConversationMessage> {
  // A message to a team goes to its Coordinator from the team's own chat, never from a list.
  if (roomProjectOf(conversationId) !== null) {
    throw notAvailable("Sending a message to a team from this screen");
  }
  const host = requireHost();
  const { document } = await readBotsDocument(host);
  const chat = document.chats.find(
    (row) => row.draftId === conversationId || row.agentId === conversationId,
  );
  if (!chat || (request.botId && chat.dotId !== request.botId)) {
    throw new ApiError("This conversation is not there.", 404, "CONVERSATION_NOT_FOUND");
  }
  const agentId = chatAgentOnHost(chat, host);
  const receipt = await sendToHost(
    "AGENT_MESSAGE_OUTCOME_UNKNOWN",
    (client) => client.sendAgentMessage(agentId, request.text, { messageId: request.id }),
    host,
  );
  void dismissChatNotifications({ serverId: host.serverId, agentId });
  return { id: request.id, queued: receipt.deliveryStatus === "queued" };
}

// Starting, renaming and removing chats, and group chats, are done in Amble's own chat screens.
export const createConversation = declined("Starting a chat from this screen");
export const createConversationJoinToken = declined("Chat invitations");
export const routeConversationMessage = declined("Routing a message between Bots");
export const updateConversation = declined("Renaming a chat from this screen");
export const deleteConversation = declined("Removing a chat from this screen");
export const markConversationRead = declined("Marking a chat read from this screen");
export const recordConversationActivity = declined("Recording chat activity");
export const signalConversationBusy = declined("Recording chat activity");
export const addConversationMember = declined("Group chats");
export const removeConversationMember = declined("Group chats");
export const uploadConversationAttachment = declined("Attachments from this screen");
export const deleteAttachment = declined("Attachments from this screen");
export const createConversationThread = declined("Chat threads");
export const createTranscription = declined("Transcription from this screen");
export const stopConversationRun = declined("Stopping a chat from this screen");
