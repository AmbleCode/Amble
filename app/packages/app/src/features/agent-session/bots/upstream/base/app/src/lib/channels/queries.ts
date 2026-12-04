// Stands in for the web conversation reads. The shared rules need only a conversation's type; the
// reads themselves are Amble's, through the seams.

/** A conversation with one or more Bots. `active` is false once a Bot in it has been deleted. */
export type AgentChannel = {
  id: string;
  name: string;
  agentIds: string[];
  threadId: string;
  active: boolean;
  /** When something was last said here, or null for a conversation nobody has used. */
  lastMessageAt: string | null;
  /** What this conversation is waiting on right now, oldest first. Absent reads as nothing. */
  work?: ChannelWork[];
  /** When `work` was read, from the update that last set it. */
  workAt?: string;
};

/** Something a conversation waits on that nobody's window is running. */
export type ChannelWork =
  | {
      kind: "handoff";
      key: string;
      /** The Bot that was asked. */
      botId: string;
      botName: string | null;
      since: string;
    }
  | {
      kind: "routine";
      key: string;
      routineId: string;
      /** The Bot the routine runs as. */
      botId: string;
      botName: string | null;
      since: string;
    };

/** A conversation plus what the list shows about it. */
export type ChannelSummary = AgentChannel & {
  /** What the conversation is called, or null. The list falls back to `opening`, then `name`. */
  summary: string | null;
  /** The person's first words in the conversation, as one plain line, or null. */
  opening?: string | null;
  lastMessage: string | null;
  lastMessageAgentId: string | null;
  createdAt: string;
  /** Whether the person pinned it. Pinned conversations sort first. */
  pinned: boolean;
  /** When the person last had it open, or null for never. */
  lastReadAt: string | null;
  /** Whether the person started it and so may rename it. Absent reads as no. */
  canRename?: boolean;
  /** Whether a turn is running in it right now. */
  busy?: boolean;
  /** Whether this is a task's own conversation. Absent reads as not one. */
  task?: boolean;
};
