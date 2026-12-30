// A Bot's request to call the person (`request_call`) rings this iPhone while Amble is open. When
// that Bot is one the Watch shows, the Watch rings too, and the first device to answer or decline
// ends the ring on the other. This module is only the hand-off between the two owners: the
// incoming-call screen (phone-calls/incoming-host.tsx) and the Watch bridge (host.tsx). Answering is
// still a tap on a device; nothing here answers or starts a microphone.

export interface WatchBotCallRing {
  requestId: string;
  serverId: string;
  agentId: string;
  /** Epoch milliseconds the request stops being current. */
  expiresAt: number;
}

/**
 * Rings the Watch for a request whose chat the Watch can reach. The call carries that chat's own
 * identity, which covers its workspace and project as well as the connection: the call is looked
 * up by it when it rings and again when it is answered.
 */
export function ringWatchForBot<T>(
  ring: Pick<WatchBotCallRing, "serverId" | "agentId">,
  targets: readonly { serverId: string; agentId: string; identity: string }[],
  liveCall: { ringIncoming(targetKey: string, identity: string): T | null },
): T | null {
  const target = targets.find(
    (row) => row.serverId === ring.serverId && row.agentId === ring.agentId,
  );
  if (!target) return null;
  return liveCall.ringIncoming(JSON.stringify([ring.serverId, ring.agentId]), target.identity);
}

type RingListener = (ring: WatchBotCallRing) => void;
type RequestListener = (requestId: string) => void;

const ringing = new Set<RingListener>();
const phoneEnded = new Set<RequestListener>();
const watchHandled = new Set<RequestListener>();

function add<T>(set: Set<T>, listener: T): () => void {
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

function notify<T>(set: Set<(value: T) => void>, value: T): void {
  for (const listener of Array.from(set)) {
    try {
      listener(value);
    } catch {
      // One listener's failure never stops the others or the ring.
    }
  }
}

/** The phone is ringing for this request. */
export const announceBotCallRing = (ring: WatchBotCallRing) => notify(ringing, ring);
/** The phone's ring for this request ended (answered, declined, expired or handled elsewhere). */
export const announceBotCallPhoneEnded = (requestId: string) => notify(phoneEnded, requestId);
/** The Watch answered or declined this request. */
export const announceBotCallWatchHandled = (requestId: string) => notify(watchHandled, requestId);

export const onBotCallRing = (listener: RingListener) => add(ringing, listener);
export const onBotCallPhoneEnded = (listener: RequestListener) => add(phoneEnded, listener);
export const onBotCallWatchHandled = (listener: RequestListener) => add(watchHandled, listener);
