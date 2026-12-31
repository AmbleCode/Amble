import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BotRoomRequest,
  BotRoomResult,
  RoomMemberStatusState,
} from "@getpaseo/protocol/bot-room";
import type {
  RoomTranscriptEntry,
  RoomTranscriptMember,
} from "@getpaseo/protocol/bot-room-transcript";
import { appendOlder, classifyRoomError, type RoomFailure } from "./transcript-model";

export interface RoomSharedClient {
  botRoom(request: BotRoomRequest): Promise<BotRoomResult>;
}

export type RoomSharedPhase = "loading" | "ready" | RoomFailure;

export interface RoomSharedModel {
  phase: RoomSharedPhase;
  /** Newest first, as the host sends them. */
  entries: RoomTranscriptEntry[];
  members: RoomTranscriptMember[];
  statuses: RoomMemberStatusState[];
  hasOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  windowLimited: boolean;
  membersLimited: boolean;
  recipientsLimited: boolean;
  sending: boolean;
  sendError: RoomFailure | null;
  refresh(): void;
  loadOlder(): void;
  /** Returns null when the room accepted the message, else why it did not. */
  send(text: string): Promise<RoomFailure | null>;
  /** The Bot whose Stop is in flight. */
  stoppingBotId: string | null;
  stopFailed: boolean;
  /** Stops the run shown for that Bot; a newer run is left alone. */
  stop(botId: string, runToken: string): void;
}

// The newest page each connection last read, so reopening a room shows it at once while the host
// reads again. In memory only; the host still checks every read, and a refusal drops it.
const lastRead = new WeakMap<RoomSharedClient, Map<string, BotRoomResult>>();

/**
 * Reads and drives one project's shared room while `active`. One page at a time; it reads on
 * show, on request, and while any Bot is still working. A response for another room or a stale
 * view is dropped. Sending is only ever an Owner action through the host's room RPC.
 */
export function useRoomShared(input: {
  client: RoomSharedClient | null;
  projectId: string;
  active: boolean;
  pollMs?: number;
}): RoomSharedModel {
  const { client, projectId, active, pollMs = 2000 } = input;
  const [phase, setPhase] = useState<RoomSharedPhase>("loading");
  const [entries, setEntries] = useState<RoomTranscriptEntry[]>([]);
  const [members, setMembers] = useState<RoomTranscriptMember[]>([]);
  const [statuses, setStatuses] = useState<RoomMemberStatusState[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [windowLimited, setWindowLimited] = useState(false);
  const [membersLimited, setMembersLimited] = useState(false);
  const [recipientsLimited, setRecipientsLimited] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<RoomFailure | null>(null);
  const [stoppingBotId, setStoppingBotId] = useState<string | null>(null);
  const [stopFailed, setStopFailed] = useState(false);
  const generation = useRef(0);
  const olderBusy = useRef(false);
  const polling = useRef(false);

  const apply = useCallback(
    (result: BotRoomResult, mine: number) => {
      if (mine !== generation.current || result.projectId !== projectId) return false;
      if (client) {
        const rooms = lastRead.get(client) ?? new Map<string, BotRoomResult>();
        lastRead.set(client, rooms.set(projectId, result));
      }
      setEntries(result.entries);
      setMembers(result.members);
      setStatuses(result.statuses);
      setCursor(result.nextCursor);
      setWindowLimited(result.windowLimited);
      setMembersLimited(result.membersLimited);
      setRecipientsLimited(result.recipientsLimited);
      setPhase("ready");
      return true;
    },
    [client, projectId],
  );

  const load = useCallback(
    (silent = false) => {
      if (silent && polling.current) return;
      if (!silent) generation.current += 1;
      const mine = silent ? generation.current : generation.current;
      olderBusy.current = false;
      setLoadingOlder(false);
      setOlderFailed(false);
      if (!client) {
        setPhase("unavailable");
        return;
      }
      const cached = silent ? undefined : lastRead.get(client)?.get(projectId);
      if (cached) apply(cached, mine);
      else if (!silent) setPhase("loading");
      if (silent) polling.current = true;
      void (async () => {
        try {
          const result = await client.botRoom({ action: "read", projectId });
          apply(result, mine);
        } catch (error) {
          if (!silent && mine === generation.current) {
            const failure = classifyRoomError(error);
            // A failed or timed out re-read keeps what is shown; a refusal never does.
            if (!cached || failure !== "error") {
              lastRead.get(client)?.delete(projectId);
              setEntries([]);
              setMembers([]);
              setStatuses([]);
              setCursor(null);
            }
            setPhase(failure);
          }
        } finally {
          if (silent) polling.current = false;
        }
      })();
    },
    [apply, client, projectId],
  );

  useEffect(() => {
    if (!active) {
      // Hidden: nothing is read, and a read still in flight is dropped.
      generation.current += 1;
      return undefined;
    }
    load();
    return () => {
      generation.current += 1;
    };
  }, [active, load]);

  const working = statuses.some((row) => row.status === "working" || row.runToken || row.needsYou);
  useEffect(() => {
    if (!active || !client || !working) return undefined;
    const timer = setInterval(() => load(true), pollMs);
    return () => clearInterval(timer);
  }, [active, client, load, pollMs, working]);

  const refresh = useCallback(() => load(), [load]);

  const loadOlder = useCallback(() => {
    if (!client || !cursor || olderBusy.current) return;
    olderBusy.current = true;
    const mine = generation.current;
    setLoadingOlder(true);
    setOlderFailed(false);
    void (async () => {
      try {
        const result = await client.botRoom({ action: "read", projectId, cursor });
        if (mine !== generation.current || result.projectId !== projectId) return;
        setEntries((shown) => appendOlder(shown, result.entries));
        setCursor(result.nextCursor);
        setWindowLimited((was) => was || result.windowLimited);
      } catch {
        if (mine === generation.current) setOlderFailed(true);
      } finally {
        if (mine === generation.current) {
          olderBusy.current = false;
          setLoadingOlder(false);
        }
      }
    })();
  }, [client, cursor, projectId]);

  const send = useCallback(
    async (text: string): Promise<RoomFailure | null> => {
      if (!client) {
        setSendError("unavailable");
        return "unavailable";
      }
      setSending(true);
      setSendError(null);
      try {
        const result = await client.botRoom({ action: "send", projectId, text });
        if (result.projectId !== projectId) {
          setSendError("error");
          return "error";
        }
        apply(result, generation.current);
        return null;
      } catch (error) {
        const failure = classifyRoomError(error);
        setSendError(failure);
        return failure;
      } finally {
        setSending(false);
      }
    },
    [apply, client, projectId],
  );

  const stop = useCallback(
    (botId: string, runToken: string) => {
      if (!client) return;
      const mine = generation.current;
      setStoppingBotId(botId);
      setStopFailed(false);
      void (async () => {
        try {
          apply(await client.botRoom({ action: "stop", projectId, botId, runToken }), mine);
        } catch {
          if (mine === generation.current) setStopFailed(true);
        } finally {
          setStoppingBotId(null);
        }
      })();
    },
    [apply, client, projectId],
  );

  return {
    phase,
    entries,
    members,
    statuses,
    hasOlder: cursor !== null,
    loadingOlder,
    olderFailed,
    windowLimited,
    membersLimited,
    recipientsLimited,
    sending,
    sendError,
    refresh,
    loadOlder,
    send,
    stoppingBotId,
    stopFailed,
    stop,
  };
}
