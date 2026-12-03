/**
 * The smallest hook that lets the Computer pane scroll a conversation to the message behind an
 * Activity row. The conversation's stream view registers how it scrolls to a message id (it already
 * has `scrollToMessage`, used by chat find and the outline); the pane asks by agent. Nothing is stored
 * beyond the live registration, and a conversation that is not mounted simply answers `false`.
 */
type MessageScroller = (messageId: string) => void;

const scrollers = new Map<string, MessageScroller>();

function key(serverId: string, agentId: string): string {
  return `${serverId}\u0000${agentId}`;
}

/** Returns the function that removes the registration (only if it is still this one). */
export function registerAgentMessageScroller(
  serverId: string,
  agentId: string,
  scroller: MessageScroller,
): () => void {
  const id = key(serverId, agentId);
  scrollers.set(id, scroller);
  return () => {
    if (scrollers.get(id) === scroller) scrollers.delete(id);
  };
}

export function scrollAgentToMessage(
  serverId: string,
  agentId: string,
  messageId: string,
): boolean {
  const scroller = scrollers.get(key(serverId, agentId));
  if (!scroller) return false;
  scroller(messageId);
  return true;
}
