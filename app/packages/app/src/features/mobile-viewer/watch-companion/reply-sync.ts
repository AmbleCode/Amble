/**
 * Reads the newest reply of the chats the watch is looking at. The phone keeps a chat's messages
 * current only while the chat is on its own screen, so without this a note sent from the wrist
 * stays "working" with no reply until the person opens that chat on the phone.
 */
export interface WatchReplyChat {
  serverId: string;
  agentId: string;
  /** Changes whenever the chat has something new. */
  stamp: string;
  /** A running turn has no final reply yet. */
  running: boolean;
  /** Finished and unread, so the watch lists it as ready. */
  ready: boolean;
}

export interface WatchReplySyncPorts {
  chats(): WatchReplyChat[];
  /** The newest reply now on the computer, or "" when the chat has none. */
  fetch(serverId: string, agentId: string): Promise<string>;
  /** A reply arrived that the watch has not been shown. */
  changed(): void;
}

/** Chats followed because the watch sent, called or opened them. */
const MAX_FOLLOWED = 6;
const MAX_PER_PASS = 6;
/** A slow computer must not hold up the answer the watch is waiting for. */
export const WATCH_REPLY_WAIT_MS = 2_500;

const chatKey = (serverId: string, agentId: string) => JSON.stringify([serverId, agentId]);

export function createWatchReplySync(ports: WatchReplySyncPorts) {
  const followed = new Set<string>();
  const replies = new Map<string, { stamp: string; text: string }>();
  const inFlight = new Map<string, Promise<void>>();

  function read(chat: WatchReplyChat, key: string): Promise<void> {
    const existing = inFlight.get(key);
    if (existing) return existing;
    const reading = ports
      .fetch(chat.serverId, chat.agentId)
      .then((text) => {
        const previous = replies.get(key)?.text;
        replies.set(key, { stamp: chat.stamp, text });
        if (previous !== text) ports.changed();
        return undefined;
      })
      // The next pass tries again. Raw host errors can carry content and go no further.
      .catch(() => {})
      .finally(() => inFlight.delete(key));
    inFlight.set(key, reading);
    return reading;
  }

  return {
    follow(serverId: string, agentId: string) {
      const key = chatKey(serverId, agentId);
      followed.delete(key);
      followed.add(key);
      for (const oldest of followed) {
        if (followed.size <= MAX_FOLLOWED) break;
        followed.delete(oldest);
      }
    },
    /** Reads every followed or unread chat that changed since it was last read. */
    async sync(): Promise<void> {
      const due: Promise<void>[] = [];
      for (const chat of ports.chats()) {
        if (due.length >= MAX_PER_PASS) break;
        const key = chatKey(chat.serverId, chat.agentId);
        if (chat.running || !(followed.has(key) || chat.ready)) continue;
        if (replies.get(key)?.stamp === chat.stamp) continue;
        due.push(read(chat, key));
      }
      if (due.length === 0) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.all(due),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, WATCH_REPLY_WAIT_MS);
        }),
      ]);
      clearTimeout(timer);
    },
    /**
     * The reply to show for a chat. What was read for the chat as it is now wins over the
     * messages the phone holds, which may be older.
     */
    reply(serverId: string, agentId: string, stamp: string, held: string): string {
      const known = replies.get(chatKey(serverId, agentId));
      if (!known?.text) return held;
      return known.stamp === stamp || !held ? known.text : held;
    },
    clear() {
      followed.clear();
      replies.clear();
    },
  };
}

export function watchReplyStamp(agent: { lastActivityAt: Date; status: string }): string {
  return `${agent.lastActivityAt.getTime()}|${agent.status}`;
}
