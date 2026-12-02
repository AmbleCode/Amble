// Whether a conversation is a Bot's, by any record this computer keeps. A Bot's chat can hold
// Spaces, memory, research and Bot connections, and not every one carries a label that says so, so
// whoever guards such a chat asks here. See README.md.

export interface BotChatRecords {
  /** The Bot the runtime enrolled the conversation as. */
  enrolledDotId(agentId: string): Promise<string | null>;
  /** The runtime counts it among Bot conversations, including a workflow's. */
  isBotAgent(agentId: string): Promise<boolean>;
  /** The chats saved in this computer's Bots document. */
  assignedChats(): Promise<ReadonlyArray<{ agentId: string | null }>>;
  /** Bot connections hold a managed reservation for it. */
  managedConnections(agentId: string): Promise<boolean>;
  /** Spaces pages are bound to it. */
  pageBound(agentId: string): Promise<boolean>;
  /** The project room it coordinates. */
  coordinator(agentId: string): Promise<unknown>;
}

/** Throws when a record cannot be read: a caller guarding the chat must then treat it as a Bot's. */
export type BotChatCheck = (agentId: string) => Promise<boolean>;

export function createBotChatCheck(records: BotChatRecords): BotChatCheck {
  return async (agentId) => {
    if ((await records.enrolledDotId(agentId)) !== null) return true;
    if (await records.isBotAgent(agentId)) return true;
    if ((await records.assignedChats()).some((chat) => chat.agentId === agentId)) return true;
    if (await records.managedConnections(agentId)) return true;
    if (await records.pageBound(agentId)) return true;
    return (await records.coordinator(agentId)) !== null;
  };
}

/**
 * For a guard that is built before Bots are: its questions wait until Bots can answer them, so
 * startup is neither read as "not a Bot" nor as a failed read.
 */
export function createDeferredBotChatCheck(): {
  check: BotChatCheck;
  bind(check: BotChatCheck): void;
} {
  let bind!: (check: BotChatCheck) => void;
  const bound = new Promise<BotChatCheck>((resolve) => {
    bind = resolve;
  });
  return { check: async (agentId) => (await bound)(agentId), bind };
}
