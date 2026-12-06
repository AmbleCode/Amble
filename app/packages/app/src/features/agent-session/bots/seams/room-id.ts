// A team chat is a project's room. Its conversation id is the project's id after this prefix, so a
// Bot's own chat (a chat link's id) can never be taken for one.
export const ROOM_PREFIX = "room:";

export function roomConversationId(projectId: string): string {
  return `${ROOM_PREFIX}${projectId}`;
}

/** The project a conversation id names as a team chat, or null for a Bot's own chat. */
export function roomProjectOf(conversationId: string): string | null {
  return conversationId.startsWith(ROOM_PREFIX) ? conversationId.slice(ROOM_PREFIX.length) : null;
}
