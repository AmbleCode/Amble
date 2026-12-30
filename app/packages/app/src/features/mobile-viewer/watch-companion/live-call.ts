import type { WatchCapability } from "./contract";

/**
 * One live call at a time, owned by the phone. The watch shows the call UI and streams audio
 * through the existing phone-relayed voice path; this state machine owns ringing, authority
 * rechecks, mute and the end. No provider key or host credential is part of a call.
 */
export type WatchCallPhase = "idle" | "ringing" | "active" | "ended";

export interface WatchCallTarget {
  targetKey: string;
  identity: string;
  title: string;
}

export interface WatchCall {
  id: string;
  targetKey: string;
  identity: string;
  title: string;
  phase: WatchCallPhase;
  startedAt: number;
  muted: boolean;
}

export interface WatchLiveCallPorts {
  now(): number;
  uuid(): string;
  /** Rechecked before ringing, before answering and at every call action. */
  canCall(target: WatchCallTarget): WatchCapability;
  findTarget(targetKey: string, identity: string): WatchCallTarget | null;
  /** Ring the watch for an incoming call. A no-op for a foreground-only build. */
  ring?(call: WatchCall): void;
  /** The watch declined a call that was ringing. */
  declined?(call: WatchCall): void;
  start(call: WatchCall): Promise<void>;
  stop(call: WatchCall): Promise<void>;
  /** One waiting request may be queued after hang-up; it is never sent directly. */
  queueAfterHangup?(call: WatchCall, text: string, messageId: string): boolean;
}

export interface WatchLiveCallController {
  /** The watch asks to call one agent. */
  start(targetKey: string, identity: string): Promise<WatchCall | null>;
  /** The phone rings the watch for an incoming call. Nothing starts until Answer. */
  ringIncoming(targetKey: string, identity: string): WatchCall | null;
  /** An incoming ring from the phone is answered or declined by the watch. */
  answer(callId: string): Promise<WatchCall | null>;
  decline(callId: string): boolean;
  mute(callId: string, muted: boolean): boolean;
  end(callId: string, pending?: { text: string; messageId: string }): Promise<boolean>;
  current(): WatchCall | null;
  dispose(): void;
  /** Pure attribution for a call turn. An unmarked delegation is the agent's, not the person's. */
  attribute(turn: WatchCallTurn): WatchCallAttribution;
}

export interface WatchCallTurn {
  speaker: "person" | "agent";
  text: string;
  /** The agent wrote something the person did not say or confirm. */
  unmarkedDelegation?: boolean;
}

export interface WatchCallAttribution {
  attributedTo: "person" | "agent";
  countsAsAnswer: boolean;
}

export function watchCallAttribution(turn: WatchCallTurn): WatchCallAttribution {
  if (turn.speaker === "agent" || turn.unmarkedDelegation === true)
    return { attributedTo: "agent", countsAsAnswer: false };
  return { attributedTo: "person", countsAsAnswer: true };
}

const RING_TTL_MS = 30_000;

export function createWatchLiveCallController(ports: WatchLiveCallPorts): WatchLiveCallController {
  let call: WatchCall | null = null;
  let disposed = false;

  function expire() {
    if (call?.phase === "ringing" && ports.now() - call.startedAt > RING_TTL_MS) call = null;
  }

  function begin(targetKey: string, identity: string, phase: WatchCallPhase): WatchCall | null {
    expire();
    if (disposed || call) return null;
    const target = ports.findTarget(targetKey, identity);
    if (!target || !ports.canCall(target).available) return null;
    call = {
      id: ports.uuid(),
      targetKey,
      identity,
      title: target.title,
      phase,
      startedAt: ports.now(),
      muted: false,
    };
    return call;
  }

  /** A failed opening drops only its own call, never one started after it ended. */
  async function abandon(opening: WatchCall): Promise<null> {
    if (call?.id === opening.id) call = null;
    await ports.stop(opening).catch(() => {});
    return null;
  }

  return {
    async start(targetKey, identity) {
      // The watch placed this call, so nothing rings: a ring would come back to it as a call from
      // the other side.
      const started = begin(targetKey, identity, "ringing");
      if (!started) return null;
      try {
        // The authority and consent the ring used must still hold at answer time.
        const target = ports.findTarget(targetKey, identity);
        if (disposed || !target || !ports.canCall(target).available) {
          call = null;
          return null;
        }
        await ports.start(started);
        if (disposed || call?.id !== started.id) return null;
        call = { ...started, phase: "active" };
        return call;
      } catch {
        return abandon(started);
      }
    },
    ringIncoming(targetKey, identity) {
      const ringing = begin(targetKey, identity, "ringing");
      if (!ringing) return null;
      ports.ring?.(ringing);
      return ringing;
    },
    async answer(callId) {
      expire();
      if (disposed || !call || call.id !== callId || call.phase !== "ringing") return null;
      const started = call;
      const target = ports.findTarget(started.targetKey, started.identity);
      if (!target || !ports.canCall(target).available) {
        call = null;
        return null;
      }
      try {
        await ports.start(started);
        if (disposed || call?.id !== callId) return null;
        call = { ...started, phase: "active" };
        return call;
      } catch {
        return abandon(started);
      }
    },
    decline(callId) {
      expire();
      if (!call || call.id !== callId || call.phase !== "ringing") return false;
      const declined = call;
      call = null;
      ports.declined?.(declined);
      return true;
    },
    mute(callId, muted) {
      if (!call || call.id !== callId || call.phase !== "active") return false;
      call = { ...call, muted };
      return true;
    },
    async end(callId, pending) {
      if (!call || call.id !== callId) return false;
      const ended = call;
      call = null;
      try {
        await ports.stop(ended);
      } catch {
        // Ending is local and best effort; the watch also stops its own audio.
      }
      if (pending && ports.queueAfterHangup?.(ended, pending.text, pending.messageId) === true)
        return true;
      return true;
    },
    current() {
      expire();
      return call;
    },
    dispose() {
      disposed = true;
      if (call) void ports.stop(call).catch(() => {});
      call = null;
    },
    attribute: watchCallAttribution,
  };
}
