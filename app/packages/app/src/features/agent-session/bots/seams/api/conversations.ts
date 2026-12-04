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
import { ApiError, declined } from "../errors";
import { currentSeamHost, requireHost, sendToHost, type SeamAgent } from "../host";
import { principal } from "../principal";
import { chatAgentOnHost, page, readBotsDocument, type SongChat } from "./shared";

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

/** Sends the person's message to a chat's agent, as the chat's own composer does. */
export async function sendConversationMessage(
  _organizationId: string,
  conversationId: string,
  request: SendConversationMessageRequest,
): Promise<SentConversationMessage> {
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
